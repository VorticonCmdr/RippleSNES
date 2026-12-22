# Running the G34 harness in Android WebView

Use a disposable debug app on a test device. The device used for G34 was
an Android 15 ARM64 emulator. A physical phone can run the same harness.
The app only needs a local asset and a WebView. Leave the Internet
permission out of its manifest. Keep debugging confined to the test app.

In a blank Android app with package `dev.ripplesnes.bench`, use this
activity and declare it as the exported launcher. Put
`<!doctype html><meta charset="utf-8"><title>RippleSNES lab</title>` in
`src/main/assets/index.html`.

```java
package dev.ripplesnes.bench;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;

public class MainActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        WebView.setWebContentsDebuggingEnabled(true);
        WebView view = new WebView(this);
        setContentView(view);
        view.setKeepScreenOn(true);
        view.getSettings().setJavaScriptEnabled(true);
        view.loadUrl("file:///android_asset/index.html#run");
    }
}
```

Install the debug build and keep it in the foreground. With Node 25,
Android platform tools, the paired build and the same two local paths as
[the desktop tests](g34.md#repeat-the-checks), run from the project root.
Set `ANDROID_SERIAL` if multiple devices are connected.

```sh
adb shell am start -n dev.ripplesnes.bench/.MainActivity
pid=$(adb shell pidof -s dev.ripplesnes.bench | tr -d '\r')
port=$(adb forward tcp:0 localabstract:webview_devtools_remote_"$pid")
node lab/superfx.js --webview "$port" --profile g33 "$STAR_FOX" "$DOOM"
node lab/superfx.js --webview "$port" --profile g34 "$STAR_FOX" "$DOOM"
node lab/superfx.js --webview "$port" "$STAR_FOX" "$DOOM"
adb forward --remove tcp:"$port"
adb shell am force-stop dev.ripplesnes.bench
```

The [adapter](../lab/superfx-webview.js) sends the modules, inputs and
cartridges over the forwarded debugging socket to the blank asset page.
Use only your own trusted test device. The local reports contain timings,
module digests and sample counts. The player site contains none of the
test inputs. The host CPU field describes the machine running Node.
Record the device, WebView version and thermal conditions separately.
