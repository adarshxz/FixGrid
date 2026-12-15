# Repair intelligence

The customer selects a technician's quote and may enter the cost of a comparable replacement. The service retrieves the quote through the customer's request ownership filter. A client cannot supply a diagnosis, repair price, stock balance or warranty through the evaluation endpoint.

## Evidence and provenance

| Evidence | Source | Use |
| --- | --- | --- |
| Type, brand, model, purchase date and condition | Customer device registration | Context and compatibility. Approximate age in months uses the purchase date and a 30.4375-day month. |
| Diagnosis and feasibility | Assigned shop's diagnosis, verification and repair state | Requires a diagnosis, a verified shop and a repair that has not been marked unrepairable. |
| Repair estimate | Accepted quote or a pending offer before its expiry | Sum of labour, captured parts prices and additional charges. |
| Replacement estimate | Customer input, in paise | Optional positive amount. Missing input remains unknown. |
| Parts | Shop stock, model compatibility and the quote's reservations | Each required part must either be reserved/installed for this job or be compatible with sufficient available units. Labour-only work needs no stock. |
| Expected usable life and offered coverage | Technician quote | Compares estimated months and warranty days with the configured policy. Actual coverage comes from the handover record. |

Version `1.0` uses the device and diagnosis as context and eligibility evidence. It makes no brand-specific reliability assumptions and assigns no automatic depreciation to older devices. A current quote is still an estimate. Costs, remaining life and parts availability can change.

## Policy

Set these API environment variables before startup. Values are project defaults, with no claim of industry consensus.

| Variable | Default | Valid range |
| --- | ---: | --- |
| `FIXGRID_REPAIR_RATIO` | 0.40 | Greater than zero and below the replacement threshold |
| `FIXGRID_REPLACE_RATIO` | 0.70 | Above the repair threshold and at most 1 |
| `FIXGRID_MIN_LIFE_MONTHS` | 12 | 1–240, integer |
| `FIXGRID_MIN_WARRANTY_DAYS` | 30 | 0–3650, integer |

The [rules](../apps/api/src/modules/intelligence/rules.ts) calculate the unrounded ratio `totalCost / replacementCost` from amounts in the same currency. The ratio remains null when replacement cost is missing. The API rejects zero or negative replacement input. The ratio may exceed 1. Display rounding never changes classification.

The first applicable rule wins.

1. **INSUFFICIENT_INFORMATION** applies when the replacement estimate, current quote or feasibility evidence is missing.
2. **REPLACEMENT_WORTH_CONSIDERING** applies at or above the replacement threshold.
3. **REPAIR_RECOMMENDED** applies at or below the repair threshold only when all parts are accounted for, expected life is known and meets the minimum, and coverage meets the minimum.
4. **COMPARE_OPTIONS** applies otherwise, including low-cost quotes with missing life estimates, short coverage or stock uncertainty.

For a synthetic boundary test with all requirements satisfied, a ratio of 0.40 permits a repair recommendation and 0.70 triggers consideration of replacement. Losing parts availability at 0.40 changes the outcome to comparison. These are policy tests, not device prices or predictions.

## Optional explanation provider

Configure `LLM_URL` with a full OpenAI-compatible chat-completions endpoint, `LLM_MODEL` with the deployed model name and `LLM_API_KEY` with its server-side credential. HTTPS is required for non-loopback hosts. The client disables redirects, uses JSON output mode and times out after 4.5 seconds.

The [explanation layer](../apps/api/src/modules/intelligence/explanation.ts) sends the fixed conclusion and six calculated factor sentences. It omits identifiers, device descriptions, diagnoses, photographs, notes and warranty text. A model can choose one to three distinct factor indices and a question topic from `COST`, `LIFE`, `WARRANTY` or `PARTS`. Zod rejects extra keys, invalid indices, duplicate choices and unknown topics. The API assembles the explanation from the selected evidence and approved question wording. The model cannot supply prices, warranty promises, diagnoses, or a different decision.

Missing configuration, a timeout, network failure, provider error or invalid response produces a deterministic conclusion plus a cost explanation. All six factors remain visible in both modes. The stored snapshot identifies whether the explanation came from `rules` or `model-assisted` composition.

## Reproducibility and tests

`POST /api/v1/intelligence/evaluate` writes one versioned snapshot per evaluation. `GET /api/v1/repair-requests/{id}/recommendation` returns the most recent evaluation across the request's quotes or null. Check the returned quote ID and evaluation timestamp before applying a stored result to a revised offer. Re-evaluate after pricing or stock changes. The snapshot records both the policy thresholds and derived booleans needed to rerun the classification.

`npm test` covers inclusive boundaries, missing evidence, unknown life, stock and coverage sensitivity, invalid policies, validated provider output and fallback via stubbed HTTP. `npm run test:integration` checks ownership, stored quote arithmetic and retrieval using PostgreSQL. These tests do not establish the quality, latency or availability of a live model provider.
