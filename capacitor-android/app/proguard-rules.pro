# Keep WebView @JavascriptInterface bridges (SystemSurfaceBridge, NativeFcmBridge)
-keepattributes *Annotation*
-keepclassmembers class app.marketmitra.android.MainActivity$* {
    @android.webkit.JavascriptInterface <methods>;
    public *;
}

# Keep Capacitor core & plugin classes invoked via reflection
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep class ee.forgr.capacitor_updater.** { *; }

# Keep Firebase Messaging & Google Play Services classes
-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**
