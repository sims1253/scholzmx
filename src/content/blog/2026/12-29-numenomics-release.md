---
title: "Numenomics"
description: "Certified compile-time model simplification with exact joint posterior sampling."
date: 2026-12-29
categories: [Statistics, Software]
tags: ["numenomics", "Bayesian", "PPL", "Rust", "MCMC"]
heroImage: ../../../assets/images/projects/numenomics-logo.webp
heroImagePositionY: -0.06
draft: false
---

I just wanted to contribute to stan a little and all of a sudden I have my own PPL and sampler. Whoops.

Today I am releasing **Numenomics `v0.8.0`**.
It's a combination of Numenomics PPL (`.num`), a declarative probabilistic programming language with a proof-carrying compiler, and **Cascade**, a multi-layer posterior inference engine.

Both run on a pure-Rust SIMD engine with no compile wait, import existing models from Stan, `brms`, PyMC, Bambi, NumPyro, and Turing.jl, and export straight to ArviZ, R's `posterior`, and Julia's `MCMCChains`.
You can also test `.num` in the browser right now (yeay for WASM!) at [numenomics.com/docs/playground/](https://numenomics.com/docs/playground/).

---

## Those who came before

Stan, PyMC, NumPyro, BlackJAX, Turing.jl, INLA, and TMB are mature tools, and Numenomics builds directly on work from those communities.
Cascade adapts `nutpie`'s Fisher geometric-mean mass matrix (Seyboldt, Carlson & Carpenter 2026) and `walnutpie`'s dyadic local-step WALNUTS (Bou-Rabee, Carpenter, Kleppe & Liu 2026). I check the Rust log-density and gradient kernels against BridgeStan `2.9.0`. INLA and TMB were useful in showing how far sparse-precision structure can take latent Gaussian models.

---

## The Compiler

Most probabilistic compilers lower a model directly to a log-density and hand the full parameter vector to a sampler.
If your model has 180 conditionally Gaussian group effects or 120 discrete HMM states, the sampler works in all of those dimensions unless you marginalize or reparameterize by hand.

Numenomics lowers a `.num` file through a typed intermediate representation (`Model -> Density<Frame> -> Program`) in seven passes:

| Pass | What it does | Verification |
| :--- | :--- | :--- |
| Pass 0 | Checks dimension identity, data/parameter/draw staging, supports, and multi-lag `seq` guards (`t >= k`, diagnostic `N30`). | Static checker |
| Pass 1 | Stabilizes floating-point idioms (`log1p`, `expm1`, `log_add_exp`, `log_diff_exp`, `log_sigmoid`, and related rules) for up to 8 rounds. | Certified (`FpStabilizeWitness`) |
| Pass 3 | Marginalizes discrete `finite[State]` HMM chains with the forward algorithm and reconstructs trajectories via FFBS. | Certified (`HmmMarginal.lean`) |
| Pass 2 & Pass 4 | Collapses grouped observations into sufficient statistics and eliminates conditionally Gaussian `LogQuad` / `BlockDiag` blocks (1D centered/non-centered, multivariate varying slopes, and multi-observation affine-Gaussian blocks with `\| mi(mask)`). | Certified + 25-word Tono Farkas cert |
| Pass 5 | Non-centers surviving hierarchical Gaussian funnels that Pass 4 could not eliminate. | Certified (`NonCenter.lean`) |
| Pass 6 | Attaches typed support bijectors (`LowerExp`, `UpperNegExp`, `IntervalLogit`, `OrderedExp`, `Simplex`, isometric Helmert `ZeroSum`, `CholCorr`) with analytic VJPs. | Differential & property tested |
| Pass 7 | Lowers the reduced density to batched reverse-mode AD and SIMD instructions. | Differential parity vs BridgeStan & `RefInterpreter` |

Every rewrite in Passes 1, 3, 4, and 5 emits a SHA-256 certificate checked at compile time by `numenomics-cert`.
For Gaussian block eliminations, it replays a 25-word Tono Farkas certificate in overflow-checked integer arithmetic to verify that every eliminated block has strictly positive precision.

All eight certified compiler rules map one-to-one to mechanized proofs in [Numenomics/pudding](https://github.com/Numenomics/pudding) (comon, it's a great pun!) on Lean 4 and Mathlib `v4.37.0`.
`pudding` currently holds 3,508 theorems and 860 lemmas in `lean/src/`, covering Cascade, Foundations, SBI, and `NumenomicsPPL`.
That includes the theorems and lemmas in `NumericalKernels.lean` backing the FP64 numerical kernels audited with Herbie (`softplus`, `log_sigmoid`, `log_add_exp`, `log_diff_exp`, large-`|z|` Cauchy and Student-$t$ tails, Kumaraswamy tails, and `cauchit_inv`).

Alongside Lean, the `no_std` leaf crate `numenomics-kernels` runs `cargo-anneal` deductive MIR verification, audited against injected mutants that are each verified to fail the proof check.

Long story short, every rewrite of the model is supported by a proof and so are lots of the foundational building blocks. This has caught a bunch of subtle bugs during development (some of whom I raised or fixed in stan as well).

---

## The Sampler

Cascade pairs white-box program analysis (Layer 2) with black-box adaptive inference (Layer 1).

When a model comes from `.num` or zero-`stanc` `--stan-import`, Layer 2 bridges the post-pass density directly into `numenomics_ir::ModelGraph`. 
It peels leading affine compositions (`u = A z + b`), extracts lower-triangular structural funnel DAGs with analytic VJP pullbacks, computes exact forward-over-reverse AD Hessian-vector products, and applies conditional-Gaussian Schur marginalization (using sparse AMD simplicial LLT and a zero-allocation Takahashi selected inverse for blocks of 16 to 4,096 dimensions) or Woodbury collapse.
Before and after sampling, Cascade audits Layer 2 against the raw target (8 random points pre-run, 16 draws per chain post-run).
If any audit fails, it discards the draws and reruns on the raw target.
I hope to eventually not need this fallback anymore but the space to cover is vast and I have run into quite some silent failure during development. 

When no program graph is available, or on whatever reduced geometry remains after Layer 2, Layer 1 works solely on `(logp, grad)`.

Layer 1 scouts for multiple modes, rotated and multi-driver funnels, folds exact signed-permutation coordinate symmetries, screens candidate basins with cross-fitted Meng–Wong bridge e-values, and samples the remaining target with bounded soft-randomized WALNUTS and Fisher or plate-shared block metrics.

---

## No compile time

Fresh C++ compilation in typical Stan workflows takes something like 10 to 30 seconds per edit from what I remember, and larger models like multivariate LKJ regressions or regime-switching HMMs can take multiple minutes.
Numenomics compiles `.num` straight to an in-memory `CompiledDensity` using AVX2+FMA vectorization on `x86_64` (with fixed symmetric tree reductions so `dot(a, b) == dot(b, a)` bit-for-bit for HMC reversibility, plus portable scalar fallbacks on ARM and WebAssembly for now).

The compile time across all 26 `.num` models I used for [evaluations](https://eval.numenomics.com/) is well below 1s (median `29 ms`, max `0.84s`).

---

## Some examples

The examples below show structural and compiler properties. 

### 1. Measurement error and missing data

Joint measurement-error models with missing covariates usually force an awkward choice: drop incomplete rows and accept attenuation bias, or sample hundreds of latent covariates by hand. In `.num`, you write the generative model directly using `| mi(missing[i])`:

```num
model exposure[Clinic, Person](
    clinic: index[Clinic][Person],
    age: real[Person],
    reading: real[Person],
    missing: bool[Person],
    y: real[Person]
) {
    mu_a ~ normal(0, 2)
    tau_a: positive ~ half_normal(1)
    b_x ~ normal(0, 1)
    b_age ~ normal(0, 1)
    sigma: positive ~ half_normal(1)
    mu_x ~ normal(0, 1)
    tau_x: positive ~ half_normal(1)
    plate c in Clinic {
        a[c] ~ normal(mu_a, tau_a)
    }
    plate i in Person {
        x[i] ~ normal(mu_x, tau_x)
        observe reading[i] ~ normal(x[i], 0.5) | mi(missing[i])
        observe y[i] ~ normal(a[clinic[i]] + b_x * x[i] + b_age * age[i], sigma)
    }
}
```

Pass 4 recognizes that each `x[i]` enters two normal factors affinely (one masked by `mi(missing[i])` and one observed through `y[i]`) and eliminates all 180 latent `x[i]` parameters at compile time.
Pass 5 skips `x` and non-centers `a[Clinic]`.
Sampling dimension drops from 199D to 19D.
Missing observations branch before reading `reading[i]`, so `NaN` placeholders in missing rows never form `0.0 * NaN`.

> margin: Proved and tested directly with `NaN` inputs. This is one of the places where it feels very nice to know that the implemented method is correct and not just a heuristic with potential blind spots.

On the gallery dataset, 4 chains of 1,000 draws run in about 0.2 s with no divergences, $\hat{R} \le 1.002$, and bulk ESS above 3,900 on `b_x`. The joint fit recovers `b_x = 0.75` (90% CI `0.61–0.89`, truth `0.80`), compared with complete-case attenuation at `0.56` (`0.46–0.67`).

### 2. Hierarchical varying slopes

For correlated varying intercepts and slopes across 85 Minnesota counties, you write the multivariate prior naturally:

```num
model radon[County, Coef, Home](
    county: index[County][Home],
    X: real[Home, Coef],
    log_radon: real[Home]
) {
    mu: real[Coef] ~ normal(0, 2)
    tau: positive[Coef] ~ half_normal(1)
    l_omega: chol_corr[Coef] ~ lkj_corr_chol(2)
    sigma: positive ~ half_normal(1)
    l_cov = diag(tau) @ l_omega
    plate c in County {
        beta[c]: real[Coef] ~ mv_normal_chol(mu, l_cov)
    }
    plate i in Home {
        observe log_radon[i] ~ normal(dot(X[i], beta[county[i]]), sigma)
    }
}
```

Pass 2 collapses the 848 homes into per-county sufficient statistics, and Pass 4 eliminates all 170 county coefficients in $2 \times 2$ blocks.
Sampling dimension drops from 179D to 6D while the uncorrelated non-centered variant drops from 175D to 5D.
After sampling the hyperparameters, Cascade reconstructs all 170 eliminated county parameters from their exact Gaussian conditional posteriors under their original names.
On the gallery dataset, chains finish with no divergences, $\hat{R} \in [1.000, 1.001]$, ESS between `2,218` and `3,808`, and all 848 Pareto $k < 0.5$.

The same pass collapses classic `eight_schools` (written centered or non-centered) from 10D to 2D (`mu` and `tau`).
In the `v0.8.0` benchmarks (`cpu-4`, 4 chains $\times$ 1,000 draws, 4 seeds), `radon_varying_slopes` (176D $\to$ 6D) finishes in `0.25s` (`1.0 ms` compile, 0 divergences), `pdb_radon_variable_intercept_slope_noncentered` (175D $\to$ 5D) runs in `0.24s` native (`4/4` Precision, 0 divergences) and `0.46s` whitebox (`4/4` Standard+, `3/4` Precision, 0 divergences) vs `2.38s` in CmdStan, and `eight_schools` (centered and non-centered) finishes in `0.02s` native / `0.03s` whitebox (`4/4` Precision, 0 divergences; CmdStan gets `1/4` Standard+ with 96 median divergences on the centered version).

### 3. Discrete HMM regime switching

In `.num`, you declare a `seq` dimension and sample discrete hidden states `z[t]` directly from `categorical`:

```num
model regimes[seq Time, State](y: real[Time]) {
    start: simplex[State] ~ dirichlet(ones(State))
    plate s in State {
        trans[s]: simplex[State] ~ dirichlet(ones(State))
    }
    level: ordered[State] ~ normal(2, 2)
    sigma: positive ~ half_normal(1)
    plate t in Time {
        z[t]: finite[State] ~ categorical(select(t == 0, start, trans[z[t - 1]]))
        observe y[t] ~ normal(level[z[t]], sigma)
    }
}
```

Pass 0 statically proves the lag index `t - 1` is guarded by `t == 0`.
Pass 3 marginalizes the entire discrete chain with the forward algorithm (129D to 6D) and reconstructs state sequences with FFBS after sampling.
On 120 hourly observations, 4 chains of 1,000 draws run with no divergences, $\hat{R} \in [1.000, 1.001]$, 119/120 hours matched to ground truth, `elpd_loo = -114.172` (SE `8.773`), and max Pareto $k = 0.486$.
On the harder `friends_hmm_regime` benchmark, Cascade finishes in `0.76s` whitebox and `0.87s` native (`4/4` Precision, 0 divergences, median $\hat{R} = 1.004$ whitebox / $1.005$ native), while NumPyro (`18.6s`, $\hat{R} = 1.92$) and CmdStan (`128.5s`, $\hat{R} = 2.07$) both score `0/4`.

### 4. Exact marginal likelihood (`logZ`) when normalization is proved

Dropped normalizing constants or unnormalized potentials silently bias marginal likelihoods.
Numenomics audits every native `.num` model for `NormalizationProvenance::Exact`, which requires no `stan-import` (`Evidence::Assumed`), no raw `Potential` factors, no unnormalized modifiers, and exactly one proper normalized prior per parameter matching its support over an acyclic dependency graph.

When `NormalizationProvenance::Exact` holds, Cascade's `with_evidence` mode returns `(log_z, log_z_se)` directly.
When elimination reaches 0D, `log_z_se` is `0.0`, otherwise Cascade estimates `logZ` with time-cross-fitted Meng–Wong bridge sampling and RQMC replicates.

---

## Benchmarks

I tried my best to run the [benchmarks](https://eval.numenomics.com/) in such a way that every peer runs the exact same mathematical posterior with its own recommended settings: CmdStan and BridgeStan compile with `-march=native` and `stanc --O1`, and NumPyro and BlackJAX SMC enforce `JAX_ENABLE_X64=1`.

MCMC peers run fixed budgets of 4 chains of 1,000 warmup + 1,000 draws (`adapt_delta = 0.8`, `max_treedepth = 10`, 4 seeds/model on `cpu-4` on an AMD Ryzen 9 5900X), and BlackJAX SMC runs 4 independent clouds of 1,000 particles.
Cascade is scored in three modes: `blackbox` (BridgeStan `(logp, grad)` only, Layer 1), `whitebox` (BridgeStan plus `ModelGraph` structural analysis, Layer 2 + Layer 1), and `full_native` (`.num` compiled directly in pure Rust with zero C++ build).

Active CPU peers in the `v0.8.0` sweep are CmdStan (`diag_e` and `dense_e`), nutpie, walnutpie, Stanli, NumPyro, and BlackJAX SMC, evaluated across 32 models (128 cells per method).

> margin: I kept 9 of those 32 models (2 PosteriorDB holdouts and 7 orthogonal models) out of my dev and autoresearch loop as a canary in case the loop was gaming on the models it saw. That hasn't been an issue in this project so far but has helped me in the past.


### All 32 models (`cpu-4`, 128 cells/method)

| Method | OK | Standard+ | Precision | Reliable | Diag Clean | Flagged | Silent Fail | Med Compile (s) | Med Wall (s) | Med Total (s) | Med Bias-ESS/s |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `numenomics_whitebox` | 128/128 | **90.6%** | **85.9%** | **100.0%** | **99.2%** | **0** | **0** | 17.15 | **0.37** | 18.54 | **848.7** |
| `numenomics_blackbox` | 128/128 | 89.1% | 79.7% | 96.1% | 90.6% | 5 | 0 | 17.15 | 1.03 | 21.19 | 287.8 |
| `stanli` | 127/128 | 71.9% | 53.1% | 79.7% | 64.1% | 24 | 2 | 0.01 | 0.99 | 1.01 | 211.9 |
| `numpyro` | 128/128 | 72.7% | 60.2% | 80.5% | 64.1% | 23 | 2 | 3.19 | 0.89 | 4.13 | 186.6 |
| `cmdstan_diag_e` | 127/128 | 74.2% | 59.4% | 81.2% | 64.1% | 22 | 2 | 14.67 | 2.66 | 17.43 | 88.6 |
| `nutpie` | 128/128 | 68.0% | 58.6% | 70.3% | 50.8% | 38 | 0 | 17.17 | 2.37 | 22.95 | 78.7 |
| `cmdstan_dense_e` | 123/128 | 67.2% | 53.9% | 76.6% | 46.9% | 25 | 5 | 14.71 | 6.05 | 21.99 | 57.0 |
| `walnutpie` | 128/128 | 28.9% | 17.2% | 27.3% | 0.0% | 92 | 1 | 17.16 | 1.25 | 21.79 | 3.5 |
| `blackjax_smc` | 116/128 | 50.0% | 40.6% | 59.4% | 69.5% | 27 | 25 | 1.79 | 54.86 | 56.67 | 3.1 |

### The 26 `.num` models (adding zero-C++ `full_native`, 104 cells/method)

When you run `.num` directly instead of going through BridgeStan's C++ build. You can see how the full native path still has some rough edges compared to the whitebox path.

| Method | OK | Standard+ | Precision | Reliable | Diag Clean | Flagged | Silent Fail | Med Compile (s) | Med Wall (s) | Med Total (s) | Med Bias-ESS/s |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `numenomics_full_native` | 104/104 | **88.5%** | **84.6%** | 98.1% | 96.2% | 2 | **0** | **0.029** | 0.42 | **0.42** | 676.9 |
| `numenomics_whitebox` | 104/104 | **88.5%** | **84.6%** | **100.0%** | **99.0%** | **0** | **0** | 17.528 | **0.37** | 18.54 | **848.7** |
| `numenomics_blackbox` | 104/104 | 87.5% | 83.7% | 97.1% | 95.2% | 3 | 0 | 17.528 | 1.03 | 20.81 | 337.4 |
| `numpyro` | 104/104 | 70.2% | 60.6% | 83.7% | 73.1% | 15 | 2 | 3.186 | 0.70 | 4.00 | 266.5 |
| `stanli` | 103/104 | 71.2% | 54.8% | 81.7% | 71.2% | 17 | 2 | 0.013 | 0.66 | 0.68 | 238.2 |
| `cmdstan_diag_e` | 103/104 | 70.2% | 59.6% | 83.7% | 73.1% | 15 | 2 | 14.598 | 2.44 | 16.85 | 88.6 |
| `nutpie` | 104/104 | 64.4% | 58.7% | 72.1% | 59.6% | 29 | 0 | 17.552 | 1.94 | 22.86 | 78.7 |
| `cmdstan_dense_e` | 99/104 | 62.5% | 52.9% | 75.0% | 53.8% | 21 | 5 | 14.606 | 6.05 | 21.99 | 57.0 |
| `walnutpie` | 104/104 | 33.7% | 21.2% | 29.8% | 0.0% | 72 | 1 | 17.546 | 1.25 | 22.47 | 5.3 |
| `blackjax_smc` | 92/104 | 50.0% | 42.3% | 60.6% | 69.2% | 20 | 21 | 1.730 | 54.86 | 56.67 | 3.5 |

Full per-model receipts, wall times, and diagnostics for every seed are published at [eval.numenomics.com](https://eval.numenomics.com/).

---

## Tooling

The `numenomics` CLI and Python/R bindings ship standard workflow checks without extra packages (Julia currently only exposes the core compiler and sampler API):

- `numenomics loo` and `numenomics loo-compare` compute Hurwitz–Zeta PSIS-LOO, WAIC, paired `elpd_diff` / `se_diff`, and Yao et al. (2018) Bayesian stacking weights.
- `numenomics priorsense` runs Kallioinen et al. (2024) power-scaling prior and likelihood sensitivity diagnostics.
- `numenomics predict --kind linpred|epred|predict` generates out-of-sample link-scale, expectation-scale, and observation-scale posterior predictions (handling new group levels automatically).
- `numenomics sbc` runs Prior SBC, Primed-Prior SBC, and data-conditioned Posterior SBC (Säilynoja, Bürkner & Vehtari 2025), replaying Pass 4 certificates on every simulation.
- [numenomics.com/docs/playground/](https://numenomics.com/docs/playground/) runs the compiler, formatter, `explain`, Stan importer, and NUTS/Cascade/MAMS samplers locally in WebAssembly.
- `numenomics-lsp` provides `N00`–`N30` diagnostics (with counterexample indices for unguarded lags), canonical formatting, and live hover showing which Pass 4 eliminations fired, Tono certificate word counts, reconstruction kernels, and Pass 6 bijectors.
- `numenomics mcp` runs an mcp server for agentic statistical workflows. Offering `num_check`, `num_explain`, async `num_sample`, `num_prior_predictive`, `num_predict`, `num_loo`, `num_loo_compare`, `num_priorsense`, `num_sbc`, `num_audit`, `num_import_stan`, and job/capability controls. 

---

## Interoperability and Installation

Numenomics should work in your existing codebase.
Every importer follows a sound-or-refuse rule where it returns an explicit diagnostic if a construct cannot be lowered with matching semantics.

For Stan and `brms`, `numenomics import-stan model.stan > model.num` translates models (also exposed as `import_stan()` in Python/R/Julia and `brms_to_num()` in R).
Across the 31 [apin](https://github.com/Numenomics/apin) `.stan` parity models, 10 lower automatically today and 21 refuse cleanly with diagnostics.
For Stan and `brms` models you keep in `.stan`, `brm_cascade()` in R runs Cascade on `brms`/BridgeStan models, and `run_stan_nuts()` in Python runs Numenomics's Rust NUTS sampler directly on a BridgeStan-compiled `.so` shared library (so you keep the Stan model without needing CmdStan's sampler).

In Python and Julia, `nm.from_pymc(pm_model)` lowers PyMC models (including Bambi models via their underlying PyMC graph), `nm.from_numpyro(model, ...)` lowers NumPyro models, `nm.sample_jax(log_prob_fn, ...)` samples arbitrary JAX log-densities directly, and `Numenomics.from_turing(model)` lowers Turing.jl models with `DynamicPPL.logjoint`.

All fits export back to standard diagnostics libraries.
Python `fit.to_arviz()` supports both ArviZ `< 1.0` (`InferenceData`) and ArviZ `>= 1.0` (`xarray.DataTree`), R `numfit` implements `posterior::as_draws_array()`, `as_draws_df()`, and `as_draws_matrix()`, and Julia converts directly with `MCMCChains.Chains(fit)`.

### Install

Rust CLI, LSP, and library crate:

```bash
cargo binstall numenomics-cli numenomics-lsp
cargo add numenomics-engine
```

Python (universal `cp310-abi3` wheels, Python 3.10+, no C++ toolchain):

```bash
pip install numenomics
pip install "numenomics[arviz]"   # optional extras: arviz, jax, numpyro, pymc, bambi
```

R (prebuilt binaries from R-universe, no local Rust/C++ toolchain on macOS/Windows/Ubuntu):

```r
install.packages(
  "numenomics",
  repos = c("https://numenomics.r-universe.dev", "https://cloud.r-project.org")
)
```

Julia (from checkout + `libnumenomics_ffi`, general registry packaging in the works):

```bash
git clone https://github.com/Numenomics/numenomics && cd numenomics
cargo build --release --locked -p numenomics-ffi
export NUMENOMICS_FFI_LIB="$PWD/target/release/libnumenomics_ffi.so"
julia -e 'using Pkg; Pkg.develop(path="bindings/julia")'
```

Browser (zero install): [numenomics.com/docs/playground/](https://numenomics.com/docs/playground/)

---

## Caveats

Many of these are just engineering problems that take effort and will hopefully be improved on in future updates.

Pass 4 skips Gaussian elimination and falls back cleanly to exact sampling or Pass 5 non-centering whenever a prior carries a distribution modifier (`trunc`, `cens`, `weight`), a latent enters a scale or heteroscedastic expression, a coupling is nonlinear, or strict positivity of a scale cannot be proved algebraically.
You can inspect every fired and skipped decision with `numenomics explain`.

The formal Lean 4 proof chain also has clear boundaries.
Front-end importers like `stan-import` are tagged `Evidence::Assumed` rather than formally proved.
Pass 6 support bijectors and fused SIMD kernels are verified by differential and property testing (`Evidence::Tested`) against BridgeStan and `RefInterpreter`.
Lean proofs reason over real numbers rather than IEEE-754 floating-point rounding for now (absolute pain but there is some work in this direction elsewhere I hope I can make use of eventually).

I will probably focus on wiring `--with-evidence` into the main `numenomics` CLI, registering the Julia package in General, expanding `import-stan` coverage, and exploring more language features like whole-posterior query/decision blocks and versioned `.num` packages.

If you have a model that breaks Cascade, an edge case in `import-stan`, or a critique of the eval fairness or Lean proofs, please send it my way :)

- Code: [github.com/Numenomics/numenomics](https://github.com/Numenomics/numenomics)
- Lean 4 proofs: [github.com/Numenomics/pudding](https://github.com/Numenomics/pudding)
- Documentation & Playground: [numenomics.com/docs/](https://numenomics.com/docs/)
- Benchmarks: [eval.numenomics.com](https://eval.numenomics.com)
- Papers: [papers.numenomics.com](https://papers.numenomics.com/) (They are slop. You can poke [Javier](https://jear2412.github.io/) if you want to grump about methods. I am just here to play with code and won't touch academia with a 10-foot pole again.) You can join the [nisaba](https://nisaba.scholzmx.com/s/EOHSm0IiFjqep01hhisiDVWV3HkgMfR7HAy7AxoYKLE) project if you want to comment/review the papers directly. Ping me for edit powers.
