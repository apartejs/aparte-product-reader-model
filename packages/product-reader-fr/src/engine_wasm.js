// GENERATED FILE — a verbatim copy of packages/product-reader/src/engine_wasm.js, bundled here
// so that this package has no dependency. Edit the original, then run
// `npm run sync-runtime` from the repository root.

// aparte-lecteur — chemin processeur rapide : noyaux WebAssembly SIMD (wasm/noyaux.c), un cœur.
// Même calcul que Modele.etats (lecteur.js) ; les poids (float32) sont copiés une fois dans la mémoire WASM.
//
//   const wasm = await EtatsWasm.creer(lecteur, octetsDeNoyauxWasm);
//   const r = await lecteur.repondreAvec((ids) => wasm.etats(ids), page, question);     // tête 1 seule
//   const r = lecteur.repondre(page, question, wasm);                                   // deux têtes (25 nov.)
//
// Deux têtes : la lecture garde les clés (après RoPE) et les valeurs de chaque passage de bloc dans la mémoire WASM
// (clés : Lmax x D ; valeurs transposées : D x (Lmax + 4), pour le produit P . V des noyaux), puis pas() écrit un
// jeton à la fois avec les mêmes noyaux (M = 1). Même interface que Modele : memoire, etats, pas, langue.

export class EtatsWasm {
  static async creer(lecteur, octets) {
    const m = lecteur.modele, Lmax = lecteur.h.config.max_len, D = m.D, Lp = Lmax + 4;
    const nPoids = Object.values(lecteur.p).reduce((s, w) => s + w.length, 0);
    let nTravail = Lmax * D * 4 + Lmax * 3 * D + Lmax * 4 * D + Lp * Lmax + m.Dh * Lp + 64;
    if (lecteur.t2) nTravail += m.ordre.length * (Lmax * D + D * Lp + 32) + lecteur.p["emb.weight"].length / D + 16;
    const octetsUtiles = 4 * (nPoids + nTravail) + (1 << 20);
    const memoire = new WebAssembly.Memory({ initial: Math.ceil(octetsUtiles / 65536) + 16 });
    const { instance } = await WebAssembly.instantiate(octets, { env: { memory: memoire } });
    return new EtatsWasm(lecteur, instance.exports, memoire, Lmax);
  }

  constructor(lecteur, ex, memoire, Lmax) {
    const m = lecteur.modele;
    this.ex = ex; this.mem = memoire; this.D = m.D; this.H = m.H; this.Dh = m.Dh; this.ordre = m.ordre;
    this.cos = m.cos; this.sin = m.sin;
    let pos = (ex.__heap_base.value + 63) & ~63;               // octets ; aligné sur 64
    const allouer = (n) => { const a = pos; pos += ((n * 4 + 63) & ~63); return a; };
    const f32 = () => new Float32Array(this.mem.buffer);
    this.w = {};
    for (const [nom, v] of Object.entries(lecteur.p)) { const a = allouer(v.length); f32().set(v, a / 4); this.w[nom] = a; }
    this.embCpu = lecteur.p["emb.weight"];
    const D = this.D, Lp = Lmax + 4;
    this.x = allouer(Lmax * D); this.xn = allouer(Lmax * D); this.qkv = allouer(Lmax * 3 * D); this.mel = allouer(Lmax * D);
    this.att = allouer(Lmax * D); this.ff = allouer(Lmax * 4 * D); this.S = allouer(Lp * Lmax); this.vt = allouer(this.Dh * Lp);
    this.Lmax = Lmax; this.LpMax = Lp;
    if (lecteur.t2) {
      this.K = this.ordre.map(() => allouer(Lmax * D));          // clés de chaque passage : position x D
      this.Vt = this.ordre.map(() => allouer(D * Lp));           // valeurs transposées : D x LpMax
      this.nVoc = this.embCpu.length / D; this.logits = allouer(this.nVoc);
    }
  }

  // mémoire d'écriture : elle vit dans la mémoire WASM ; ce jeton ne fait que vérifier la place
  memoire(n) {
    if (!this.K) throw new Error("EtatsWasm : modèle sans tête 2");
    if (n > this.Lmax) throw new Error(`EtatsWasm : ${n} positions, la mémoire en a ${this.Lmax}`);
    return true;
  }

  etats(ids, memoire = null) {
    const { D, H, Dh, ex } = this, L = ids.length, Lp = (L + 3) & ~3, F = new Float32Array(this.mem.buffer);
    const x = this.x / 4, qkv = this.qkv / 4, vt = this.vt / 4, m2 = Dh / 2, LpM = this.LpMax;
    for (let t = 0; t < L; t++) F.set(this.embCpu.subarray(ids[t] * D, ids[t] * D + D), x + t * D);
    const w = this.w, echelle = 1 / Math.sqrt(Dh);
    for (let i = 0; i < this.ordre.length; i++) {
      const pre = "blocs." + this.ordre[i] + ".";
      ex.norme(this.x, L, D, w[pre + "n1.weight"], w[pre + "n1.bias"], this.xn);
      ex.gemm_nt(this.xn, D, w[pre + "att.qkv.weight"], D, this.qkv, 3 * D, L, 3 * D, D, w[pre + "att.qkv.bias"]);
      // RoPE sur q et k (en JS : L x D opérations)
      for (let t = 0; t < L; t++) for (let part = 0; part < 2; part++) for (let hh = 0; hh < H; hh++) {
        const o = qkv + t * 3 * D + part * D + hh * Dh, co = t * m2;
        for (let i = 0; i < m2; i++) {
          const c = this.cos[co + i], s = this.sin[co + i], a = F[o + i], b = F[o + m2 + i];
          F[o + i] = a * c - b * s; F[o + m2 + i] = a * s + b * c;
        }
      }
      if (memoire) {                                             // tête 2 : garder clés et valeurs de ce passage
        const kb = this.K[i] / 4, vb = this.Vt[i] / 4;
        for (let t = 0; t < L; t++) {
          const o = qkv + t * 3 * D;
          F.copyWithin(kb + t * D, o + D, o + 2 * D);
          for (let d = 0; d < D; d++) F[vb + d * LpM + t] = F[o + 2 * D + d];
        }
      }
      for (let hh = 0; hh < H; hh++) {
        // scores (L x L, pas Lp) = q_h . k_h^T ; softmax ; mel_h = P . V_h  (V_h transposé, pas Lp)
        ex.gemm_nt(this.qkv + 4 * hh * Dh, 3 * D, this.qkv + 4 * (D + hh * Dh), 3 * D, this.S, Lp, L, L, Dh, 0);
        ex.softmax_lignes(this.S, L, L, Lp, echelle);
        for (let d = 0; d < Dh; d++) {
          const ro = vt + d * Lp, so = qkv + 2 * D + hh * Dh + d;
          for (let j = 0; j < L; j++) F[ro + j] = F[so + j * 3 * D];
          for (let j = L; j < Lp; j++) F[ro + j] = 0;
        }
        ex.gemm_nt(this.S, Lp, this.vt, Lp, this.mel + 4 * hh * Dh, D, L, Dh, Lp, 0);
      }
      ex.gemm_nt(this.mel, D, w[pre + "att.sortie.weight"], D, this.att, D, L, D, D, w[pre + "att.sortie.bias"]);
      ex.ajouter(this.x, this.att, L * D);
      ex.norme(this.x, L, D, w[pre + "n2.weight"], w[pre + "n2.bias"], this.xn);
      ex.gemm_nt(this.xn, D, w[pre + "ff.net.0.weight"], D, this.ff, 4 * D, L, 4 * D, D, w[pre + "ff.net.0.bias"]);
      ex.gelu(this.ff, L * 4 * D);
      ex.gemm_nt(this.ff, 4 * D, w[pre + "ff.net.2.weight"], 4 * D, this.att, D, L, D, 4 * D, w[pre + "ff.net.2.bias"]);
      ex.ajouter(this.x, this.att, L * D);
    }
    ex.norme(this.x, L, D, w["norme.weight"], w["norme.bias"], this.xn);
    return new Float32Array(this.mem.buffer, this.xn, L * D).slice();
  }

  // Tête 2 : un jeton écrit à la position pos (comme Modele.pas) ; il voit les positions 0..pos de chaque passage.
  pas(id, pos) {
    const { D, H, Dh, ex, w } = this, F = new Float32Array(this.mem.buffer), LpM = this.LpMax;
    const x = this.x / 4, qkv = this.qkv / 4, m2 = Dh / 2, echelle = 1 / Math.sqrt(Dh);
    const N = pos + 1, Np = (N + 3) & ~3, co = pos * m2;
    F.set(this.embCpu.subarray(id * D, id * D + D), x);
    for (let i = 0; i < this.ordre.length; i++) {
      const pre = "blocs." + this.ordre[i] + ".", kb = this.K[i], vb = this.Vt[i];
      ex.norme(this.x, 1, D, w[pre + "n1.weight"], w[pre + "n1.bias"], this.xn);
      ex.gemm_nt(this.xn, D, w[pre + "att.qkv.weight"], D, this.qkv, 3 * D, 1, 3 * D, D, w[pre + "att.qkv.bias"]);
      for (let part = 0; part < 2; part++) for (let hh = 0; hh < H; hh++) {
        const o = qkv + part * D + hh * Dh;
        for (let k = 0; k < m2; k++) {
          const c = this.cos[co + k], s = this.sin[co + k], a = F[o + k], b = F[o + m2 + k];
          F[o + k] = a * c - b * s; F[o + m2 + k] = a * s + b * c;
        }
      }
      F.copyWithin(kb / 4 + pos * D, qkv + D, qkv + 2 * D);
      for (let d = 0; d < D; d++) F[vb / 4 + d * LpM + pos] = F[qkv + 2 * D + d];
      for (let hh = 0; hh < H; hh++) {
        // scores (1 x N) = q_h . K_h^T ; softmax (met à 0 les colonnes N..Np-1) ; mel_h = P . V_h
        ex.gemm_nt(this.qkv + 4 * hh * Dh, 3 * D, kb + 4 * hh * Dh, D, this.S, Np, 1, N, Dh, 0);
        ex.softmax_lignes(this.S, 1, N, Np, echelle);
        ex.gemm_nt(this.S, Np, vb + 4 * hh * Dh * LpM, LpM, this.mel + 4 * hh * Dh, D, 1, Dh, Np, 0);
      }
      ex.gemm_nt(this.mel, D, w[pre + "att.sortie.weight"], D, this.att, D, 1, D, D, w[pre + "att.sortie.bias"]);
      ex.ajouter(this.x, this.att, D);
      ex.norme(this.x, 1, D, w[pre + "n2.weight"], w[pre + "n2.bias"], this.xn);
      ex.gemm_nt(this.xn, D, w[pre + "ff.net.0.weight"], D, this.ff, 4 * D, 1, 4 * D, D, w[pre + "ff.net.0.bias"]);
      ex.gelu(this.ff, 4 * D);
      ex.gemm_nt(this.ff, 4 * D, w[pre + "ff.net.2.weight"], 4 * D, this.att, D, 1, D, 4 * D, w[pre + "ff.net.2.bias"]);
      ex.ajouter(this.x, this.att, D);
    }
    ex.norme(this.x, 1, D, w["norme.weight"], w["norme.bias"], this.xn);
    return new Float32Array(this.mem.buffer, this.xn, D).slice();
  }

  // tête de langue : la table d'entrée (liée) -> scores (nVoc)
  langue(h) {
    const F = new Float32Array(this.mem.buffer), D = this.D;
    F.set(h, this.xn / 4);
    this.ex.gemm_nt(this.xn, D, this.w["emb.weight"], D, this.logits, this.nVoc, 1, this.nVoc, D, 0);
    return new Float32Array(this.mem.buffer, this.logits, this.nVoc).slice();
  }
}
