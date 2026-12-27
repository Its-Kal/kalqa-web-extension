# KalQA Permissions

KalQA asks for powerful browser permissions because it is a QA tool. Each permission has a specific job, and data is processed locally.

| Permission | Why KalQA needs it |
| --- | --- |
| `activeTab` | Access the current tab after the user clicks KalQA. |
| `scripting` | Inject the content script that scans, fills, clicks, and asserts on the page. |
| `sidePanel` | Show the KalQA interface beside the tested page. |
| `storage` | Save test cases, timeline, and recording state locally. |
| `tabCapture` | Capture the active tab stream when the user presses Record. |
| `offscreen` | Run `MediaRecorder` in a Manifest V3 offscreen document. |
| `debugger` | Emulate responsive viewports and capture CDP screenshots. |
| Optional `<all_urls>` host access | Requested only from the **Site access** button when `activeTab` is not enough after navigation. |

## Privacy rules

- No backend, analytics, or tracking.
- No page data is uploaded by KalQA.
- Recording starts only from an explicit user action.
- Password, token, OTP, CVV, and similar values are masked in generated test data, recorded actions, and reports.
- Safe Mode confirms submit and dangerous clicks.
- KalQA does not bypass CAPTCHA, OTP, payment, or login protections.

## Chrome warnings

Chrome may warn that `debugger` and `tabCapture` can read or change website data. That warning is expected for this category of extension: responsive emulation needs the DevTools Protocol, and tab recording needs a media stream. Users should install KalQA only from source they trust and review this document before granting optional site access.
