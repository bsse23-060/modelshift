# Model card — LR/001

**Purpose:** Explain monitoring failure modes by contrasting covariate-distribution signals and labeled performance signals. Not intended for real decisions or automated alerting.

**Model:** Three-feature L2-regularized logistic classifier, fitted using 600 full-batch gradient-descent epochs, learning rate 0.12, L2 0.02 and prediction threshold 0.5. No feature standardization is necessary for this synthetic generator; all original feature distributions are standard normal. The frozen fit is reused for all windows.

**Data:** No real observations, users, demographics, personal attributes or operational data. Seed 17 trains 2,200 rows; seed 29 provides a 700-row independent reference; seed 41 provides a 700-row monitoring source. Regimes reuse matched latent draws. Matched data are not independent evidence from four deployments.

**Performance:** Reference accuracy 77.4%, F1 0.752; stable accuracy 78.0%; nuisance shift accuracy 79.0%; concept-only 47.4%; mixed 23.4%. See the reproducible raw JSON for counts. These deliberately constructed scenarios illustrate model monitoring behaviors, not predictive quality on real data.

**Probability quality:** Brier score / ECE: reference 0.152 / 5.7%, stable 0.148 / 3.7%, covariate-only 0.148 / 4.4%, concept-only 0.347 / 28.1%, mixed 0.580 / 63.5%. Concept-only retains identical prediction scores but the outcomes change. Fixed bins and finite samples limit the interpretation of ECE. Current calibration is unknown without labels.

**Policy:** PSI on ten frozen reference bins with 0.5-count additive smoothing, default warning 0.20. Accuracy decline of at least 5 percentage points versus reference triggers a separate performance signal. Neither setting is statistically calibrated. Univariate PSI can miss correlation changes; false positive signals can arise from finite sampling. Label delay is a display/export simulation only: the raw synthetic fixture contains all known outcomes for reproducibility. A no-signal decision does not prove safety.

**Provenance:** Initial implementation and synthetic experiment created with AI assistance. No real-world performance claims or code license grant are made.
