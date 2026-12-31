# Device screen

Select a connected Android device, open **Devices** and choose **View screen**.
Click or tap the picture, drag to swipe, or hold for at least half a second
for a long press. Studio sends a single gesture on release. Swipe and hold
durations are limited to five seconds. **Back**, **Home** and **Wake** use the
same selected device. An orientation change cancels a gesture in progress.
After clicking the screen, use the arrow keys, Enter, Backspace, Space or
Escape for Android navigation. Input is sent in order. Closing or hiding
the screen cancels queued gestures and keys.

- **Live** appears after the first decoded H.264 picture reaches the canvas.
  An idle Android display can stop sending pictures while remaining connected.
- **Snapshots** uses Android screen captures when the stream or decoder fails,
  or when there is no picture within eight seconds. Hover over the mode for
  the reason. Studio waits one second after each capture before polling again
  and requests a fresh image after input.
- **Unavailable** means the capture also failed. Check the device connection
  and authorization. Use **Refresh screen** to retry live video.

Hiding Studio stops video and snapshot polling. Showing it starts a fresh
connection if the panel is still open. Closing the panel, changing device
or project, or opening layout preview ends the session.

## Renderer checks

Studio pulls one complete Annex B access unit per read and pauses at three
pending decoder requests. It preserves compressed dependencies and keeps
only the newest decoded frame for the next animation frame. A new keyframe
with changed display dimensions or codec resets the decoder. The canvas
uses decoded pixel dimensions, while display fit and touch coordinates use
the reported Android display size when available.

Run `node --test tests/p23-mirror.test.cjs tests/onboarding.test.cjs` with
Playwright Core and Chromium installed. Set `PLAYWRIGHT_CORE` to the local
package path when needed. These tests control decoder scheduling and IPC
to exercise queue bounds, rotation, pointer mapping, late replies and
fallback. The separate `npm run test:mirror` desktop test uses actual H.264
video and a fixture ADB transport. Its timing includes window readback.
Physical-device latency also depends on capture, encoding and the connection.
