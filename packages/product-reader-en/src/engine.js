// GENERATED FILE — a verbatim copy of packages/product-reader/src/engine.js, bundled here
// so that this package has no dependency. Edit the original, then run
// `npm run sync-runtime` from the repository root.

// aparte-lecteur — moteur JavaScript, sans dépendance (tête 1 : trouver le passage, ou « rien » ; tête 2, si le
// fichier en a une : choisir oui / non / neutre et écrire la phrase, où <|copie|> devient le passage tel quel).
//
// Lit le fichier `.bin` produit par exporter_lecteur.py (format LECT 1). Même calcul que modele.py
// (LecteurQuestionDabord, lecture dans les deux sens ; la phrase s'écrit de gauche à droite, avec une mémoire des
// clés et valeurs de la lecture) en float32. Chemin de référence en JS pur ; les chemins rapides (WASM SIMD,
// WebGPU) devront rendre les mêmes réponses (pour l'instant, ils ne font que la tête 1).
//
//   import { chargerLecteur } from "./lecteur.js";
//   const lecteur = await chargerLecteur(await fetch("lecteur-m8nn.bin").then(r => r.arrayBuffer()));
//   lecteur.repondre(textePage, "how thick is it?")
//   // -> { texte: "22 cm", passages: [{ debut, fin, texte }], ecart: 7.1, abstention: null,
//   //      lecture: { tokens: 812, limite: 1024, tronquee: false }, ms: 1234 }

const DECOUPE = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;

// ------------------------------------------------------------------ lecture du fichier

function fp16(u) {
  const s = (u & 0x8000) ? -1 : 1, e = (u >> 10) & 0x1f, m = u & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

export function lire(buffer) {
  const oct = new Uint8Array(buffer), vue = new DataView(buffer);
  if (String.fromCharCode(...oct.subarray(0, 4)) !== "LECT") throw new Error("pas un fichier LECT");
  const nEntete = vue.getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(oct.subarray(8, 8 + nEntete)));
  if (h.format !== 1) throw new Error("format " + h.format + " non supporté");
  let p = 8 + nEntete;
  const poids = {};
  for (const t of h.tenseurs) {
    const n = t.forme.reduce((a, b) => a * b, 1), w = new Float32Array(n);
    if (t.type === "f32") {
      for (let i = 0; i < n; i++) w[i] = vue.getFloat32(p + 4 * i, true);
    } else {
      // q2 / q4 : niveaux non signés décalés de 2^(bits-1), bit de poids faible en premier, puis échelles fp16
      const bits = t.type === "q2" ? 2 : 4, lignes = t.forme[0], cols = n / lignes, decal = 1 << (bits - 1);
      const nOct = Math.ceil(n * bits / 8), masque = (1 << bits) - 1;
      for (let l = 0; l < lignes; l++) {
        const ech = fp16(vue.getUint16(p + nOct + 2 * l, true));
        for (let c = 0; c < cols; c++) {
          const i = l * cols + c, bit = i * bits;
          const k = ((oct[p + (bit >> 3)] >> (bit & 7)) & masque) - decal;   // 2 et 4 divisent 8 : pas de chevauchement
          w[i] = (k + 0.5) * ech;
        }
      }
    }
    poids[t.nom] = w;
    p += t.octets;
  }
  return { h, poids };
}

// ------------------------------------------------------------------ tokenizer (BPE byte-level, comme HF)

class Tokenizer {
  constructor(t, ajoutes = {}) {
    this.octets = t.octets; this.fusions = t.fusions; this.ajoutes = ajoutes;
    this.fusion = new Map();                       // a * 65536 + b -> [rang, resultat]
    t.fusions.forEach(([a, b, r], k) => this.fusion.set(a * 65536 + b, [k, r]));
    this.enc = new TextEncoder();
    this.tab = null;                               // id -> octets, construite au premier décodage
  }

  // ids -> texte, comme le décodeur ByteLevel de HF : octets mis bout à bout, puis UTF-8 (remplacement si invalide)
  decoder(ids) {
    if (this.tab === null) {
      const tab = new Map();
      this.octets.forEach((id, b) => tab.set(id, Uint8Array.of(b)));
      for (const [a, b, r] of this.fusions) {      // par rang : a et b existent déjà
        const x = tab.get(a), y = tab.get(b);
        if (x && y && !tab.has(r)) { const z = new Uint8Array(x.length + y.length); z.set(x); z.set(y, x.length); tab.set(r, z); }
      }
      for (const [i, s] of Object.entries(this.ajoutes)) tab.set(Number(i), this.enc.encode(s));
      this.tab = tab;
    }
    const morceaux = ids.map((i) => this.tab.get(i) || new Uint8Array(0));
    const tout = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0));
    let o = 0; for (const m of morceaux) { tout.set(m, o); o += m.length; }
    return new TextDecoder("utf-8").decode(tout);
  }

  // ids + offsets [début, fin) en unités UTF-16 du texte (trim_offsets = false)
  encoder(texte) {
    const ids = [], offsets = [];
    for (const m of texte.matchAll(DECOUPE)) {
      const debut = m.index, toks = [];
      let i = 0;
      for (const ch of m[0]) {
        const n = ch.length;
        for (const o of this.enc.encode(ch)) toks.push([this.octets[o], i, i + n]);
        i += n;
      }
      for (;;) {                                   // fusions par rang croissant
        let meilleur = -1, ou = -1, res = 0;
        for (let j = 0; j < toks.length - 1; j++) {
          const f = this.fusion.get(toks[j][0] * 65536 + toks[j + 1][0]);
          if (f !== undefined && (meilleur < 0 || f[0] < meilleur)) { meilleur = f[0]; ou = j; res = f[1]; }
        }
        if (meilleur < 0) break;
        toks.splice(ou, 2, [res, toks[ou][1], toks[ou + 1][2]]);
      }
      for (const [tid, a, b] of toks) { ids.push(tid); offsets.push([debut + a, debut + b]); }
    }
    return { ids, offsets };
  }
}

// ------------------------------------------------------------------ calcul

function norme(x, L, D, g, b, out) {
  for (let t = 0; t < L; t++) {
    const o = t * D;
    let m = 0; for (let d = 0; d < D; d++) m += x[o + d]; m /= D;
    let v = 0; for (let d = 0; d < D; d++) { const e = x[o + d] - m; v += e * e; } v /= D;
    const inv = 1 / Math.sqrt(v + 1e-5);
    for (let d = 0; d < D; d++) out[o + d] = (x[o + d] - m) * inv * g[d] + b[d];
  }
  return out;
}

function erf(x) {  // Abramowitz-Stegun 7.1.26, erreur < 1.5e-7
  const s = x < 0 ? -1 : 1; x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
}

// y[L x N] = x[L x K] · W[N x K]^T + b[N]   (poids torch : une ligne par sortie)
function lineaire(x, L, K, W, b, N, out) {
  for (let t = 0; t < L; t++) {
    const xo = t * K, yo = t * N;
    for (let n = 0; n < N; n++) {
      const wo = n * K;
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, k = 0;
      for (; k + 3 < K; k += 4) {
        s0 += x[xo + k] * W[wo + k]; s1 += x[xo + k + 1] * W[wo + k + 1];
        s2 += x[xo + k + 2] * W[wo + k + 2]; s3 += x[xo + k + 3] * W[wo + k + 3];
      }
      for (; k < K; k++) s0 += x[xo + k] * W[wo + k];
      out[yo + n] = s0 + s1 + s2 + s3 + (b ? b[n] : 0);
    }
  }
  return out;
}

class Modele {
  constructor(h, p) {
    const c = h.config;
    this.D = c.D; this.H = c.H; this.Dh = c.D / c.H; this.ordre = h.ordre; this.p = p;
    // tables RoPE : cos/sin (max_len x Dh/2)
    const m2 = this.Dh / 2;
    this.cos = new Float32Array(c.max_len * m2); this.sin = new Float32Array(c.max_len * m2);
    for (let i = 0; i < m2; i++) {
      const f = Math.fround(10000 ** (-(2 * i) / this.Dh));
      for (let t = 0; t < c.max_len; t++) {
        const a = Math.fround(t * f);
        this.cos[t * m2 + i] = Math.cos(a); this.sin[t * m2 + i] = Math.sin(a);
      }
    }
  }

  rope(t, L, base, stride, p0 = 0) {  // t : (L x stride) ; tourne chaque tête de q ou k en place (positions p0..)
    const { H, Dh } = this, m2 = Dh / 2;
    for (let l = 0; l < L; l++) for (let hh = 0; hh < H; hh++) {
      const o = l * stride + base + hh * Dh, r = (p0 + l) * m2;
      for (let i = 0; i < m2; i++) {
        const c = this.cos[r + i], s = this.sin[r + i], a = t[o + i], b = t[o + m2 + i];
        t[o + i] = a * c - b * s; t[o + m2 + i] = a * s + b * c;
      }
    }
  }

  // mémoire d'écriture (tête 2) : clés (après RoPE) et valeurs de chaque passage de bloc, pour Lmax positions
  memoire(Lmax) {
    return this.ordre.map(() => ({ k: new Float32Array(Lmax * this.D), v: new Float32Array(Lmax * this.D) }));
  }

  bloc(n, x, L, tmp, kv = null) {
    const { D, H, Dh, p } = this, pre = "blocs." + n + ".";
    const xn = norme(x, L, D, p[pre + "n1.weight"], p[pre + "n1.bias"], tmp.xn);
    const qkv = lineaire(xn, L, D, p[pre + "att.qkv.weight"], p[pre + "att.qkv.bias"], 3 * D, tmp.qkv);
    this.rope(qkv, L, 0, 3 * D); this.rope(qkv, L, D, 3 * D);
    if (kv) for (let t = 0; t < L; t++) {
      kv.k.set(qkv.subarray(t * 3 * D + D, t * 3 * D + 2 * D), t * D);
      kv.v.set(qkv.subarray(t * 3 * D + 2 * D, t * 3 * D + 3 * D), t * D);
    }
    const mel = tmp.mel, sc = tmp.sc, echelle = 1 / Math.sqrt(Dh);
    for (let hh = 0; hh < H; hh++) {
      const qo = hh * Dh, ko = D + hh * Dh, vo = 2 * D + hh * Dh;
      for (let i = 0; i < L; i++) {                       // lecture dans les deux sens : tous voient tous
        let max = -Infinity;
        const qi = i * 3 * D + qo;
        for (let j = 0; j < L; j++) {
          const kj = j * 3 * D + ko;
          let s = 0;
          for (let d = 0; d < Dh; d++) s += qkv[qi + d] * qkv[kj + d];
          s *= echelle; sc[j] = s; if (s > max) max = s;
        }
        let z = 0;
        for (let j = 0; j < L; j++) { const e = Math.exp(sc[j] - max); sc[j] = e; z += e; }
        const o = i * D + hh * Dh;
        for (let d = 0; d < Dh; d++) mel[o + d] = 0;
        for (let j = 0; j < L; j++) {
          const w = sc[j] / z, vj = j * 3 * D + vo;
          for (let d = 0; d < Dh; d++) mel[o + d] += w * qkv[vj + d];
        }
      }
    }
    const att = lineaire(mel, L, D, p[pre + "att.sortie.weight"], p[pre + "att.sortie.bias"], D, tmp.att);
    for (let i = 0; i < L * D; i++) x[i] += att[i];
    const xn2 = norme(x, L, D, p[pre + "n2.weight"], p[pre + "n2.bias"], tmp.xn);
    const f1 = lineaire(xn2, L, D, p[pre + "ff.net.0.weight"], p[pre + "ff.net.0.bias"], 4 * D, tmp.ff);
    for (let i = 0; i < L * 4 * D; i++) { const v = f1[i]; f1[i] = 0.5 * v * (1 + erf(v / Math.SQRT2)); }
    const f2 = lineaire(f1, L, 4 * D, p[pre + "ff.net.2.weight"], p[pre + "ff.net.2.bias"], D, tmp.att);
    for (let i = 0; i < L * D; i++) x[i] += f2[i];
  }

  // ids dans l'ordre LU (question, puis page, puis <|reponse|>) -> états (L x D) ; memoire : voir memoire()
  etats(ids, memoire = null) {
    const { D, p } = this, L = ids.length, E = p["emb.weight"];
    const x = new Float32Array(L * D);
    for (let t = 0; t < L; t++) x.set(E.subarray(ids[t] * D, ids[t] * D + D), t * D);
    const tmp = { xn: new Float32Array(L * D), qkv: new Float32Array(L * 3 * D), mel: new Float32Array(L * D),
                  sc: new Float32Array(L), att: new Float32Array(L * D), ff: new Float32Array(L * 4 * D) };
    this.ordre.forEach((n, i) => this.bloc(n, x, L, tmp, memoire ? memoire[i] : null));
    return norme(x, L, D, p["norme.weight"], p["norme.bias"], new Float32Array(L * D));
  }

  // Tête 2 : un jeton écrit à la position pos (ordre lu), qui voit toute la lecture et les jetons écrits avant lui
  // (de gauche à droite) ; ajoute ses clés et valeurs à la mémoire. -> état (D)
  pas(id, pos, memoire) {
    const { D, H, Dh, p } = this, E = p["emb.weight"], echelle = 1 / Math.sqrt(Dh);
    const x = Float32Array.from(E.subarray(id * D, id * D + D));
    const xn = new Float32Array(D), qkv = new Float32Array(3 * D), mel = new Float32Array(D),
          att = new Float32Array(D), ff = new Float32Array(4 * D), sc = new Float32Array(pos + 1);
    this.ordre.forEach((n, i) => {
      const pre = "blocs." + n + ".", { k: K, v: V } = memoire[i];
      norme(x, 1, D, p[pre + "n1.weight"], p[pre + "n1.bias"], xn);
      lineaire(xn, 1, D, p[pre + "att.qkv.weight"], p[pre + "att.qkv.bias"], 3 * D, qkv);
      this.rope(qkv, 1, 0, 3 * D, pos); this.rope(qkv, 1, D, 3 * D, pos);
      K.set(qkv.subarray(D, 2 * D), pos * D); V.set(qkv.subarray(2 * D, 3 * D), pos * D);
      for (let hh = 0; hh < H; hh++) {
        const o = hh * Dh;
        let max = -Infinity;
        for (let j = 0; j <= pos; j++) {
          let s = 0; const kj = j * D + o;
          for (let d = 0; d < Dh; d++) s += qkv[o + d] * K[kj + d];
          s *= echelle; sc[j] = s; if (s > max) max = s;
        }
        let z = 0;
        for (let j = 0; j <= pos; j++) { const e = Math.exp(sc[j] - max); sc[j] = e; z += e; }
        for (let d = 0; d < Dh; d++) mel[o + d] = 0;
        for (let j = 0; j <= pos; j++) {
          const w = sc[j] / z, vj = j * D + o;
          for (let d = 0; d < Dh; d++) mel[o + d] += w * V[vj + d];
        }
      }
      lineaire(mel, 1, D, p[pre + "att.sortie.weight"], p[pre + "att.sortie.bias"], D, att);
      for (let d = 0; d < D; d++) x[d] += att[d];
      norme(x, 1, D, p[pre + "n2.weight"], p[pre + "n2.bias"], xn);
      lineaire(xn, 1, D, p[pre + "ff.net.0.weight"], p[pre + "ff.net.0.bias"], 4 * D, ff);
      for (let d = 0; d < 4 * D; d++) { const v = ff[d]; ff[d] = 0.5 * v * (1 + erf(v / Math.SQRT2)); }
      lineaire(ff, 1, 4 * D, p[pre + "ff.net.2.weight"], p[pre + "ff.net.2.bias"], D, att);
      for (let d = 0; d < D; d++) x[d] += att[d];
    });
    return norme(x, 1, D, p["norme.weight"], p["norme.bias"], new Float32Array(D));
  }

  // tête de langue : même table que l'entrée (liée) -> scores (V)
  langue(h) {
    const E = this.p["emb.weight"], V = E.length / this.D;
    return lineaire(h, 1, this.D, E, null, V, new Float32Array(V));
  }
}

function logSoftmax(v) {
  let max = -Infinity; for (const s of v) if (s > max) max = s;
  let z = 0; for (const s of v) z += Math.exp(s - max);
  const l = Math.log(z) + max;
  return v.map((s) => s - l);
}

// ------------------------------------------------------------------ le lecteur

export class Lecteur {
  constructor(buffer) {
    const { h, poids } = lire(buffer);
    this.h = h; this.tok = new Tokenizer(h.tokenizer, h.ajoutes); this.modele = new Modele(h, poids); this.p = poids;
    this.seuil = h.seuil;
    this.t2 = h.tete2 || null;              // modèle à deux têtes : choix oui / non / neutre et phrase écrite
  }

  // Comme donnees.convertir : -> { ids (ordre des exemples), nPage, offsets, tronquee }
  // Deux têtes : la page est coupée plus tôt, pour laisser la place d'écrire (marge) dans la même lecture.
  preparer(page, question) {
    const { speciaux: s, config: c, max_question } = this.h;
    const q = this.tok.encoder(question.split(/\s+/).filter(Boolean).join(" ")).ids.slice(0, max_question);
    const enc = this.tok.encoder(page);
    const budget = Math.max(0, c.max_len - (this.t2 ? this.t2.marge : 0) - 3 - q.length);
    const idsP = enc.ids.slice(0, budget);
    return { ids: [s["<|page|>"], ...idsP, s["<|question|>"], ...q, s["<|reponse|>"]], nPage: idsP.length,
             nQ: q.length, offsets: enc.offsets.slice(0, budget), tronquee: idsP.length < enc.ids.length };
  }

  // Pages longues (10 déc.) : des fenêtres de la taille d'une lecture, qui se chevauchent de `chevauchement` jetons
  // (un passage fait au plus 30 jetons), au plus `maxFenetres` ; le même découpage que fenetres.py.
  preparerFenetres(page, question, { chevauchement = 128, maxFenetres = 4 } = {}) {
    const { speciaux: s, config: c, max_question } = this.h;
    const q = this.tok.encoder(question.split(/\s+/).filter(Boolean).join(" ")).ids.slice(0, max_question);
    const enc = this.tok.encoder(page);
    const B = Math.max(0, c.max_len - (this.t2 ? this.t2.marge : 0) - 3 - q.length), n = enc.ids.length;
    const pas = Math.max(1, B - chevauchement), out = [];
    for (let d = 0; ; d += pas) {
      const idsP = enc.ids.slice(d, d + B);
      out.push({ ids: [s["<|page|>"], ...idsP, s["<|question|>"], ...q, s["<|reponse|>"]], nPage: idsP.length,
                 nQ: q.length, offsets: enc.offsets.slice(d, d + B), debutJeton: d });
      if (d + B >= n || out.length >= maxFenetres) break;
    }
    const tronquee = out[out.length - 1].debutJeton + B < n;
    for (const ex of out) ex.tronquee = tronquee;
    return out;
  }

  // -> { debut, fin (positions 1..nPage), ecart } : meilleur passage, et son écart au score « rien »
  // ordre lu : <|question|> q... <|page|> p... <|reponse|>
  ordreLu(ex) {
    const n = ex.nPage;
    return [ex.ids[n + 1], ...ex.ids.slice(n + 2, n + 2 + ex.nQ), ex.ids[0], ...ex.ids.slice(1, n + 1), ex.ids[ex.ids.length - 1]];
  }

  pointer(ex, h = null) {
    const { D, p } = { D: this.modele.D, p: this.p }, n = ex.nPage, Lq = 1 + ex.nQ;
    const lu = this.ordreLu(ex);
    if (h === null) h = this.modele.etats(lu);
    const L = lu.length;
    const posLu = (k) => (k === "rep" ? L - 1 : Lq + k);          // position lue du jeton de page k (1..n)
    const hRep = h.subarray((L - 1) * D, L * D);
    const proj = (W, v) => lineaire(v, 1, D, W, null, D, new Float32Array(D));
    const qd = proj(p["W_qd.weight"], hRep), qf = proj(p["W_qf.weight"], hRep);
    const rac = Math.sqrt(D), sd = new Float32Array(n + 1), sf = new Float32Array(n + 1);
    const kd = new Float32Array(D), kf = new Float32Array(D);
    for (let k = 0; k <= n; k++) {                                // k = 0 : « rien » (le jeton <|reponse|>)
      const o = posLu(k === 0 ? "rep" : k) * D, hv = h.subarray(o, o + D);
      lineaire(hv, 1, D, p["W_kd.weight"], null, D, kd); lineaire(hv, 1, D, p["W_kf.weight"], null, D, kf);
      let a = 0, b = 0; for (let d = 0; d < D; d++) { a += kd[d] * qd[d]; b += kf[d] * qf[d]; }
      sd[k] = a / rac; sf[k] = b / rac;
    }
    const ld = logSoftmax(sd), lf = logSoftmax(sf), maxSpan = this.h.max_span;
    let meilleur = -Infinity, deb = 1, fin = 1;
    for (let i = 1; i <= n; i++) for (let j = i; j <= Math.min(n, i + maxSpan - 1); j++) {
      const s = ld[i] + lf[j];
      if (s > meilleur) { meilleur = s; deb = i; fin = j; }
    }
    return { debut: deb, fin, ecart: meilleur - (ld[0] + lf[0]), lu };
  }

  // moteur : ce qui calcule (memoire, etats, pas, langue) ; par défaut le JS pur, ou EtatsWasm (lecteur_wasm.js)
  // ecrire = false (9 déc., format citation) : le passage et le choix seulement, sans écrire la phrase de la tête 2
  repondre(page, question, moteur = this.modele, options = {}) {
    return this.lire(this.preparer(page, question), page, moteur, options);
  }

  // une lecture d'un exemple préparé (preparer, ou une fenêtre de preparerFenetres)
  lire(ex, page, moteur = this.modele, { ecrire = true } = {}) {
    const t0 = performance.now();
    if (!this.t2) return this.finir(ex, page, ex.nPage > 0 ? this.pointer(ex) : null, t0);
    // deux têtes : une lecture (gardée en mémoire), le passage, puis le choix et la phrase si on répond
    let r = null, memoire = null, h = null;
    if (ex.nPage > 0) {
      const lu = this.ordreLu(ex), t2 = this.t2;
      memoire = moteur.memoire(lu.length + 1 + (ecrire ? (t2.passage ? t2.max_passage + 1 : 0) + t2.max_reponse : 0));
      h = moteur.etats(lu, memoire);
      r = this.pointer(ex, h);
    }
    const res = this.finir(ex, page, r, t0);
    res.msLecture = res.ms;
    if (res.passages.length) {
      Object.assign(res, ecrire ? this.ecrire(r.lu.length, h, memoire, res.passages[0].texte, moteur)
                                : { choix: this.choisir(r.lu.length, h) });
      res.ms = Math.round(performance.now() - t0);
    }
    return res;
  }

  // le choix oui / non / neutre, lu au jeton <|reponse|> (dernier lu) : -> { nom, probs, k } | null
  choisir(L, h) {
    const t2 = this.t2, D = this.modele.D, E = this.p["emb.weight"];
    if (!t2.choix) return null;
    const etat = h.subarray((L - 1) * D, L * D);
    const s = t2.jetons_choix.map((id) => { let a = 0; for (let d = 0; d < D; d++) a += etat[d] * E[id * D + d]; return a; });
    const mx = Math.max(...s), e = s.map((v) => Math.exp(v - mx)), z = e.reduce((a, b) => a + b, 0);
    const probs = e.map((v) => v / z);
    let k = 0; for (let i = 1; i < probs.length; i++) if (probs[i] > probs[k]) k = i;
    return { nom: t2.noms_choix[k], probs, k };
  }

  // Tête 2 (comme tete2.rediger, glouton) : le choix lu au jeton <|reponse|>, posé devant ; le passage redonné puis
  // une fin de ligne ; puis le gabarit jusqu'à la fin de ligne, où <|copie|> devient le passage tel quel.
  // -> { texte (la phrase), gabarit, choix: { nom, probs } | null, jetonsEcrits }
  ecrire(L, h, memoire, passage, M = this.modele) {
    const t2 = this.t2, D = this.modele.D;
    let etat = h.subarray((L - 1) * D, L * D);                  // <|reponse|>
    const avant = [];
    const c = this.choisir(L, h);
    const choix = c ? { nom: c.nom, probs: c.probs } : null;
    if (c) avant.push(t2.jetons_choix[c.k]);
    const net = passage.split(/\s+/).filter(Boolean).join(" ");
    if (t2.passage) avant.push(...this.tok.encoder(" " + net).ids.slice(0, t2.max_passage), t2.fin);
    let pos = L;
    for (const id of avant) etat = M.pas(id, pos++, memoire);
    const sortie = [];
    for (let k = 0; k < t2.max_reponse; k++) {
      const lg = M.langue(etat);
      if (k === 0) lg[t2.fin] = -Infinity;                       // jamais une phrase vide
      let t = 0; for (let i = 1; i < lg.length; i++) if (lg[i] > lg[t]) t = i;
      if (t === t2.fin) break;
      sortie.push(t);
      if (k + 1 < t2.max_reponse) etat = M.pas(t, pos++, memoire);
    }
    const gabarit = this.tok.decoder(sortie).trim();
    const texte = gabarit.split("<|copie|>").join(net).split(/\s+/).filter(Boolean).join(" ");
    return { texte, gabarit, choix, jetonsEcrits: sortie.length };
  }

  // etats : fonction async (ids lus -> Float32Array L x D), ex. le chemin WebGPU
  async repondreAvec(etats, page, question) {
    const t0 = performance.now(), ex = this.preparer(page, question);
    const r = ex.nPage > 0 ? this.pointer(ex, await etats(this.ordreLu(ex))) : null;
    return this.finir(ex, page, r, t0);
  }

  finir(ex, page, r, t0) {
    if (r === null) r = { debut: 0, fin: 0, ecart: -Infinity };
    const lecture = { tokens: ex.ids.length, limite: this.h.config.max_len, tronquee: ex.tronquee };
    let passage = null;
    if (r.debut > 0) {
      const a = ex.offsets[r.debut - 1][0], b = ex.offsets[r.fin - 1][1], brut = page.slice(a, b);
      const g = brut.length - brut.trimStart().length, d = brut.length - brut.trimEnd().length;
      passage = { debut: a + g, fin: b - d, texte: brut.trim() };
    }
    const repond = passage !== null && r.ecart >= this.seuil;
    return { texte: repond ? passage.texte : "", passages: repond ? [passage] : [], meilleur: passage, ecart: r.ecart,
             abstention: repond ? null : (passage ? "confiance_basse" : "rien_trouve"), lecture,
             ms: Math.round(performance.now() - t0) };
  }
}

export async function chargerLecteur(buffer) { return new Lecteur(buffer); }
