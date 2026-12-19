package app.marketmitra.android;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep WebView cleanly below the Android status bar / camera cutout (no edge-to-edge overlap).
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);

        // On Android 16+ (API 36+) where windowOptOutEdgeToEdgeEnforcement is ignored,
        // apply system-bar + cutout + IME insets directly on the root content container
        // so headers never slide under the status bar and the keyboard still resizes cleanly.
        if (Build.VERSION.SDK_INT >= 36) {
            View content = findViewById(android.R.id.content);
            if (content != null) {
                ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                    Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                    v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                    return new WindowInsetsCompat.Builder(windowInsets)
                        .setInsets(
                            WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                            Insets.NONE
                        )
                        .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                        .build();
                });
                ViewCompat.requestApplyInsets(content);
            }
        }
    }
}
