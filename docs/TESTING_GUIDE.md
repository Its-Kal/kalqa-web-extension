# KalQA Testing Guide

## Positive testing

Use valid data and verify the flow succeeds.

Example registration flow:

1. Scan the page.
2. Click **Positive**.
3. Review generated values.
4. Click submit and confirm Safe Mode.
5. Assert page text contains the success message.
6. Export the report.

## Negative testing

Use invalid data and verify the product fails gracefully: clear validation, no crash, no partial save, and no security leak.

Example:

1. Click **Negative**.
2. Submit the form.
3. Run a **Validation message appears** assertion.
4. Record the tab and add a bug marker if the form is accepted incorrectly.

## Boundary testing

Boundary values sit exactly on a rule edge, where off-by-one bugs are common.

Examples:

- Age range 17–60: test 16, 17, 60, and 61.
- Password minimum 8: test 7 and 8 characters.
- Name maximum 60: test 60 and 61 characters.

KalQA's Boundary fill uses the field constraints it can read from the DOM. Pair it with Negative fill to test just outside the boundary.

## Responsive testing

Run at least one small phone, one tablet, and one desktop preset. Check:

- Horizontal scrolling or clipped content.
- Overlapping text and controls.
- Broken or distorted images.
- Touch targets that are too small.
- Navigation that becomes unreachable.

The demo page contains a 720px-wide banner so mobile presets should fail until the banner is fixed.

## Regression testing

Record a stable critical flow once, replay it after changes, and finish with an assertion. Good candidates: login, search, create item, checkout with test data, and logout.

## Bug report checklist

A useful KalQA report should answer:

- What was tested?
- What data was used?
- What were the exact steps?
- What was expected?
- What actually happened?
- Which URL, browser, and viewport were used?
- Where is the screenshot or video timestamp?
- How severe is the impact?
