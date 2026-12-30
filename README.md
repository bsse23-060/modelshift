# ModelShift — offline model monitoring laboratory

**[Live interactive demo](https://bsse23-060.github.io/modelshift/)** · [GitHub repository](https://github.com/bsse23-060/modelshift/)

Does distribution drift always mean a deployed model is failing? Not necessarily. ModelShift is a reproducible experiment that separates input-distribution change from outcome degradation in a **fictional, synthetic binary-classification problem**.

![Notebook showing four synthetic windows and a selected distribution](docs/notebook.png)

## Explore the research notebook

- Train a deterministic regularised logistic classifier on 2,200 synthetic observations and freeze its weights.
- Fit reference histogram edges on a separate 700-row holdout, then monitor four 700-row scenarios.
- Compare a feature-by-window PSI heatmap, reference/current histograms, classifier outcome metrics, confusion counts and coefficient magnitudes.
- Inspect fixed-width probability calibration bins, Brier score, expected calibration error (ECE), and sample counts to distinguish probability quality from binary accuracy.
- Change PSI and accuracy-drop thresholds; turn off outcome labels to simulate delayed supervision.
- Compare your own plain numeric CSV windows (10–10,000 rows, 1–30 matching named columns), with finite-value, header, and shape validation, tie-aware reference bins, and a configurable PSI signal. The included real example derives January and July 2011 daily rides and normalized weather from [UCI Bike Sharing](https://doi.org/10.24432/C5W894), Fanaee-T (2013), CC BY 4.0. No unknown data is applied to the synthetic classifier, and PSI is not a measure of prediction quality.
- Export a transparent synthetic monitoring report. Current performance values are omitted when labels are hidden.

The application uses no actual customer data, external service, tracking, or paid API. The local model and synthetic experiments run in the browser.

## Run

Requires Node 20+ and a modern browser; no runtime dependencies.

```sh
npm start
# Open http://127.0.0.1:4176
npm ci --ignore-scripts
npm test
npm run evaluate
npx playwright install chromium --only-shell
npm run smoke
```

The static root is compatible with GitHub Pages. Use an HTTP server rather than opening the HTML directly. The smoke test supports a local browser with `CHROMIUM_PATH` or `PLAYWRIGHT_CHANNEL=chrome`; set `CAPTURE=1` to update screenshots.

## Experiment design

The original data-generating process draws three independent standard normal features. A seeded uniform draw is compared with sigmoid(1.8 x + 1.4 y − 0.25) to generate a binary label. Training uses seed 17; the baseline reference uses seed 29; the monitoring scenarios reuse source rows drawn with seed 41. Training fits gradient descent with L2 regularisation and a fixed classification threshold of 0.5. It learns coefficients approximately [1.262, 1.128, 0.010]. No retraining occurs between windows.

```mermaid
flowchart LR
    A[Training seed 17] --> B[Logistic fit] --> C[Frozen model]
    D[Reference seed 29] --> E[Fixed histogram edges]
    F[Monitoring seed 41] --> G[Matched synthetic regimes]
    E --> H[PSI per feature and score]
    G --> H
    C --> H
    C --> I[Classification metrics]
    G --> I
    H --> J[Threshold review]
    I --> J
```

PSI divides the reference into ten quantile bins, and reuses those edges for the current window. Each bin receives 0.5 pseudocounts. PSI = sum((q_i − p_i) ln(q_i/p_i)) for smoothed reference proportions p and current proportions q. A score distribution comparison uses identical logic on classifier outputs. The default threshold 0.20 is a heuristic, not a statistical significance claim. Accuracy drop is compared to the held-out reference (default 5 percentage points). This is a research illustration, not a deployment policy recommendation.

For the **custom CSV comparison**, a repeated reference decile cut at `v` gets a singleton bin: `[v, next representable number above v)`. Inputs are JavaScript binary64 values. This separates mass at a repeated reading from values strictly above it, even for zero or negative readings. For example, in the included real January/July windows, daily rentals exceed 1,900 on 2 of 31 January days and all 31 July days. Comparing those numeric indicators should flag the change, not group both 0 and 1 in one bin. Distinct quantile cuts use the ordinary fixed intervals; changes entirely within any such interval can still be invisible. The exported JSON records the method and exact bounds.

## Reproducible results

Held-out reference accuracy **77.4%** and F1 **0.752** (700 rows). The four scenario windows share matched latent draws to isolate the mechanisms. Concept-only uses exactly the same observed features and predictions as the stable window.

| Monitoring scenario | x PSI | y PSI | z PSI | Score PSI | Accuracy | F1 | Default signal |
|---|---:|---:|---:|---:|---:|---:|---|
| Stable | .016 | .007 | .018 | .028 | 78.0% | .756 | none |
| Covariate only | .016 | .007 | 4.578 | .029 | 79.0% | .769 | distribution |
| Concept only | .016 | .007 | .018 | .028 | 47.4% | .416 | performance |
| Mixed | 2.023 | .007 | .018 | 1.178 | 23.4% | .205 | both |

* Covariate-only shifts nuisance_z by +2.5 while retaining labels and informative inputs. The learned weight of nuisance_z is near zero, so PSI alone raises a distribution signal without a corresponding accuracy drop.
* Concept-only reverses the effect of signal_x in the label generator; **features and prediction scores stay exactly matched to the stable window**. The classifier deteriorates by 30 percentage points versus held-out reference even though PSI stays below threshold.
* Mixed shifts signal_x by +1.5 and reverses its effect. Both distribution and performance thresholds are triggered.

See `data/experiment.json` for exact reproducible counts, edges, fitted coefficients and scores. Exported numerical artifacts are rounded to 9 decimals to keep the reproducibility check robust across JavaScript runtimes.

## Model card / limits

Model type: three-feature logistic classifier with synthetic Bernoulli labels. Training 2,200 independent generated rows; separate held-out reference of 700. Each scenario uses 700 matched latent draws, so comparisons isolate interventions but are not independent samples or external validation. No people, accounts, protected categories or deployed decisions are represented.

PSI is univariate and may miss joint-distribution changes; quantile binning and smoothing affect its value. A stable PSI does not prove no drift, and a threshold crossing does not prove that feature shift caused performance changes. Finite windows produce nonzero PSI despite same-distribution stable data. Thresholds were selected for explanation, not validated for controlled false-alarm rate. Accuracy alone may be misleading under prevalence shift; F1 and confusion counts offer complementary diagnostics. Delayed or biased labels would undermine actual performance estimates. Label delay display hides outcomes but does not model a realistic missingness mechanism. This lab is educational only, not a production model monitor.

## Repository

`src/engine.mjs` shared deterministic generation/training/monitoring functions; `data/experiment.json` reproducible outputs; `app.mjs`, `index.html`, `styles.css` original notebook UI; `tests/` core tests and `scripts/` evaluation, static server and browser interaction test.

Original cool-white research notebook and distribution matrix visual direction inspired by general MLOps monitoring interfaces. No copied assets or private data. The initial implementation and synthetic scenarios were created with AI assistance; verify and extend the project before making personal authorship or performance claims.

Additional context: [Model card](docs/model-card.md) and [a research article discussing PSI and performance-oriented stability monitoring](https://www.mdpi.com/2227-9091/7/2/53). Calibration uses 10 fixed probability bins. ECE is sample-weighted absolute difference between mean predicted probability and observed prevalence; Brier score is mean squared probability error. These finite-window estimates are descriptive and not tests of calibration. Both current metrics and observed probabilities are suppressed while labels are hidden.

The label-delay switch simulates unavailable outcome metrics on the interface and selected export, not access control; outcomes remain available in the public synthetic fixture for reproducibility.

## A 90-second investigation
1. Select Covariate-only and inspect nuisance_z. Expand **Explain this PSI score, bin by bin**; the largest bin contribution exposes the part of the distribution driving the signal.
2. Select Concept-only. PSI stays close to stable despite the large accuracy drop. Turn off outcome labels, and observe that the monitor can no longer establish performance.
3. Select Mixed; change the illustrative thresholds and export the report. The thresholds do not retrain the model.

For production context, see [Google's ML systems monitoring guidance](https://developers.google.com/machine-learning/crash-course/production-ml-systems/monitoring). This independent simulation illustrates separate monitoring signals, not a copy of Google's platform or a deployment policy. The displayed bin contributions exactly sum to PSI before rounding; the same fixed edges and pseudocounts apply.
