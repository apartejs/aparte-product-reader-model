// WebAssembly SIMD (128-bit) kernels of the reader: the heavy part of Modele.etats (src/engine.js), used by
// src/engine_wasm.js. Build: see build.sh. No library: exp and erf are written here.
#include <wasm_simd128.h>

#define EXPORT(nom) __attribute__((export_name(#nom)))

// C[i*ldc + j] = sum_k A[i*lda + k] * B[j*ldb + k]  (+ b[j] if b), K a multiple of 4.
// Blocks of 2 rows x 4 columns: each load of A is used 4 times, each load of B twice.
EXPORT(gemm_nt)
void gemm_nt(const float *A, int lda, const float *B, int ldb, float *C, int ldc, int M, int N, int K,
             const float *b) {
  int i = 0;
  for (; i + 1 < M; i += 2) {
    const float *a0 = A + i * lda, *a1 = a0 + lda;
    int j = 0;
    for (; j + 3 < N; j += 4) {
      const float *b0 = B + j * ldb, *b1 = b0 + ldb, *b2 = b1 + ldb, *b3 = b2 + ldb;
      v128_t s00 = wasm_f32x4_splat(0), s01 = s00, s02 = s00, s03 = s00;
      v128_t s10 = s00, s11 = s00, s12 = s00, s13 = s00;
      for (int k = 0; k < K; k += 4) {
        v128_t x0 = wasm_v128_load(a0 + k), x1 = wasm_v128_load(a1 + k);
        v128_t w0 = wasm_v128_load(b0 + k), w1 = wasm_v128_load(b1 + k);
        v128_t w2 = wasm_v128_load(b2 + k), w3 = wasm_v128_load(b3 + k);
        s00 = wasm_f32x4_add(s00, wasm_f32x4_mul(x0, w0)); s01 = wasm_f32x4_add(s01, wasm_f32x4_mul(x0, w1));
        s02 = wasm_f32x4_add(s02, wasm_f32x4_mul(x0, w2)); s03 = wasm_f32x4_add(s03, wasm_f32x4_mul(x0, w3));
        s10 = wasm_f32x4_add(s10, wasm_f32x4_mul(x1, w0)); s11 = wasm_f32x4_add(s11, wasm_f32x4_mul(x1, w1));
        s12 = wasm_f32x4_add(s12, wasm_f32x4_mul(x1, w2)); s13 = wasm_f32x4_add(s13, wasm_f32x4_mul(x1, w3));
      }
#define SOMME(v) (wasm_f32x4_extract_lane(v, 0) + wasm_f32x4_extract_lane(v, 1) + \
                  wasm_f32x4_extract_lane(v, 2) + wasm_f32x4_extract_lane(v, 3))
      float c0 = b ? b[j] : 0, c1 = b ? b[j + 1] : 0, c2 = b ? b[j + 2] : 0, c3 = b ? b[j + 3] : 0;
      C[i * ldc + j] = SOMME(s00) + c0; C[i * ldc + j + 1] = SOMME(s01) + c1;
      C[i * ldc + j + 2] = SOMME(s02) + c2; C[i * ldc + j + 3] = SOMME(s03) + c3;
      C[(i + 1) * ldc + j] = SOMME(s10) + c0; C[(i + 1) * ldc + j + 1] = SOMME(s11) + c1;
      C[(i + 1) * ldc + j + 2] = SOMME(s12) + c2; C[(i + 1) * ldc + j + 3] = SOMME(s13) + c3;
    }
    for (; j < N; j++) {
      const float *bj = B + j * ldb;
      v128_t s0 = wasm_f32x4_splat(0), s1 = s0;
      for (int k = 0; k < K; k += 4) {
        v128_t w = wasm_v128_load(bj + k);
        s0 = wasm_f32x4_add(s0, wasm_f32x4_mul(wasm_v128_load(a0 + k), w));
        s1 = wasm_f32x4_add(s1, wasm_f32x4_mul(wasm_v128_load(a1 + k), w));
      }
      float c = b ? b[j] : 0;
      C[i * ldc + j] = SOMME(s0) + c; C[(i + 1) * ldc + j] = SOMME(s1) + c;
    }
  }
  for (; i < M; i++) {
    const float *a0 = A + i * lda;
    for (int j = 0; j < N; j++) {
      const float *bj = B + j * ldb;
      v128_t s = wasm_f32x4_splat(0);
      for (int k = 0; k < K; k += 4) s = wasm_f32x4_add(s, wasm_f32x4_mul(wasm_v128_load(a0 + k), wasm_v128_load(bj + k)));
      C[i * ldc + j] = SOMME(s) + (b ? b[j] : 0);
    }
  }
}

// float32 exp (Cephes): 2^n * polynomial, relative error ~1e-7
static float expf_(float x) {
  if (x < -87.3f) return 0.0f;
  if (x > 88.7f) x = 88.7f;
  float n = __builtin_floorf(x * 1.44269504088896341f + 0.5f);
  x = x - n * 0.693359375f + n * 2.12194440e-4f;
  float z = x * x;
  float y = ((((( 1.9875691500E-4f * x + 1.3981999507E-3f) * x + 8.3334519073E-3f) * x + 4.1665795894E-2f) * x
            + 1.6666665459E-1f) * x + 5.0000001201E-1f) * z + x + 1.0f;
  int e = (int)n + 127;
  union { int i; float f; } u = { .i = e << 23 };
  return y * u.f;
}

// rows of M values (row stride >= M): softmax in place after multiplying by scale;
// columns M..stride-1 are set to 0 (padding for a K multiple of 4 in gemm_nt)
EXPORT(softmax_lignes)
void softmax_lignes(float *S, int lignes, int M, int pas, float echelle) {
  for (int r = 0; r < lignes; r++) {
    float *s = S + r * pas, mx = -3.0e38f;
    for (int j = M; j < pas; j++) s[j] = 0;
    for (int j = 0; j < M; j++) { s[j] *= echelle; if (s[j] > mx) mx = s[j]; }
    float z = 0;
    for (int j = 0; j < M; j++) { s[j] = expf_(s[j] - mx); z += s[j]; }
    float inv = 1.0f / z;
    for (int j = 0; j < M; j++) s[j] *= inv;
  }
}

static float erf_(float x) {   // Abramowitz-Stegun 7.1.26, as in engine.js
  float s = x < 0 ? -1.0f : 1.0f; x = x < 0 ? -x : x;
  float t = 1.0f / (1.0f + 0.3275911f * x);
  return s * (1.0f - (((((1.061405429f * t - 1.453152027f) * t) + 1.421413741f) * t - 0.284496736f) * t
                      + 0.254829592f) * t * expf_(-x * x));
}

EXPORT(gelu)
void gelu(float *x, int n) { for (int i = 0; i < n; i++) x[i] = 0.5f * x[i] * (1.0f + erf_(x[i] * 0.70710678118f)); }

EXPORT(norme)
void norme(const float *x, int L, int D, const float *g, const float *b, float *y) {
  for (int t = 0; t < L; t++) {
    const float *r = x + t * D; float m = 0, v = 0;
    for (int d = 0; d < D; d++) m += r[d];
    m /= D;
    for (int d = 0; d < D; d++) { float e = r[d] - m; v += e * e; }
    v /= D;
    float inv = 1.0f / __builtin_sqrtf(v + 1e-5f);
    for (int d = 0; d < D; d++) y[t * D + d] = (r[d] - m) * inv * g[d] + b[d];
  }
}

EXPORT(ajouter)
void ajouter(float *x, const float *y, int n) {
  int i = 0;
  for (; i + 3 < n; i += 4) wasm_v128_store(x + i, wasm_f32x4_add(wasm_v128_load(x + i), wasm_v128_load(y + i)));
  for (; i < n; i++) x[i] += y[i];
}
