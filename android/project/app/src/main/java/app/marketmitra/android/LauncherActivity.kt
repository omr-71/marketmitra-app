package app.marketmitra.android

import android.Manifest
import android.app.Activity
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.media.MediaPlayer
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.View
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class LauncherActivity : Activity() {
    companion object {
        private const val HOME_URL = "https://www.marketmitra.app/home"
        private const val AUTH_URL = "https://www.marketmitra.app/auth"
        private const val AUTH_CALLBACK_SCHEME = "marketmitra"
        private const val AUTH_CALLBACK_HOST = "auth-callback"
        private const val OFFLINE_BASE_URL = "https://offline.marketmitra.local/"
        private const val OFFLINE_RETRY_URL = "marketmitra://retry"
        private const val APK_UA_TOKEN = "MarketMitraAPK"
        private const val PREFS_NAME = "market_mitra_native"
        private const val PREF_SURFACE_MODE = "last_surface_mode"
        private const val PREF_NOTIFICATION_PERMISSION_ASKED = "notification_permission_asked"
        private const val SURFACE_AUTH = "auth"
        private const val SURFACE_APP = "app"
        private const val AUTH_SURFACE_COLOR = 0xFF07130D.toInt()
        private const val APP_SURFACE_COLOR = 0xFFF9FAFB.toInt()
        private const val REQUEST_PERMISSIONS = 1001
        private const val REQUEST_FILE_PICKER = 1002
        private const val REQUEST_CAMERA = 1003
        private const val REQUEST_NOTIFICATION_PERMISSION = 1004
        private const val EXIT_CONFIRM_WINDOW_MS = 2000L
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var startupLoader: LinearLayout
    private lateinit var startupBrand: TextView
    private lateinit var startupSpinner: ProgressBar
    private lateinit var insetsController: WindowInsetsControllerCompat
    private lateinit var webView: WebView
    private val mainHandler = Handler(Looper.getMainLooper())
    private var connectivityManager: ConnectivityManager? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private var lastAttemptedUrl: String = HOME_URL
    private var activeSurfaceMode: String = SURFACE_AUTH
    private var isShowingOffline: Boolean = false
    private var isRetrying: Boolean = false
    private var hasMainFrameError: Boolean = false
    private var hasRevealedWebView: Boolean = false
    private var hasNotifiedReady: Boolean = false
    private var isAwaitingOAuthCallback: Boolean = false
    private var pendingHistoryClearAfterRecovery: Boolean = false
    private var lastOfflineRenderAtMs: Long = 0L
    private var lastBackPressAtMs: Long = 0L
    private var exitToast: Toast? = null
    private var backInvokedCallback: Any? = null

    private val autoRetryRunnable = Runnable {
        if (isShowingOffline && isNetworkAvailable()) {
            retryLoad(auto = true)
        }
    }
    private val revealFallbackRunnable = Runnable {
        revealWebView(animated = true)
    }
    private val postLoadRevealRunnable = Runnable {
        revealWebView(animated = true)
    }
    private val oauthCancelNotifyRunnable = Runnable {
        if (isAwaitingOAuthCallback) {
            isAwaitingOAuthCallback = false
            if (!isShowingOffline) {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('marketmitra:oauth-cancelled'));",
                    null
                )
            }
        }
    }

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraImageUri: Uri? = null
    private var pendingPermissionRequest: PermissionRequest? = null
    private var pendingGeolocationOrigin: String? = null
    private var pendingGeolocationCallback: GeolocationPermissions.Callback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        val launchedUri = intent?.data
        val notificationExtraUrl = resolveNotificationTargetUrl(intent)
        val initialUrl = when {
            isAuthCallbackUri(launchedUri) -> buildWebAuthCallbackUrl(launchedUri!!)
            isMarketMitraUrl(launchedUri?.toString()) -> launchedUri.toString()
            notificationExtraUrl != null -> notificationExtraUrl
            else -> HOME_URL
        }
        val initialSurface = resolveInitialSurfaceMode(initialUrl)
        setTheme(if (initialSurface == SURFACE_AUTH) R.style.Theme_MarketMitra_Dark else R.style.Theme_MarketMitra)
        super.onCreate(savedInstanceState)

        // Eliminate Android 12+ splash icon exit animation and hide any OEM-injected iconView immediately.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            splashScreen.setOnExitAnimationListener { splashScreenView ->
                splashScreenView.iconView?.visibility = View.GONE
                splashScreenView.alpha = 0f
                splashScreenView.remove()
            }
        }

        // Edge-to-edge with system bars matched to the active auth (#07130D) or app (#F9FAFB) surface.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT

        setContentView(R.layout.activity_launcher)

        insetsController = WindowInsetsControllerCompat(window, window.decorView)
        rootContainer = findViewById(R.id.root_container)
        startupLoader = findViewById(R.id.startup_loader)
        startupBrand = findViewById(R.id.startup_brand)
        startupSpinner = findViewById(R.id.startup_spinner)
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars())
            val ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(
                bars.left,
                bars.top,
                bars.right,
                maxOf(bars.bottom, ime.bottom)
            )
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(rootContainer)

        webView = findViewById(R.id.webview)
        webView.visibility = View.INVISIBLE
        webView.alpha = 0f
        // Let Chromium render directly into the hardware-accelerated activity surface (avoid double FBO compositing).
        webView.setLayerType(View.LAYER_TYPE_NONE, null)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        }
        webView.isNestedScrollingEnabled = false
        webView.isScrollbarFadingEnabled = true
        applySurfaceTheme(initialSurface, persist = false)
        configureWebView()
        registerNetworkObserver()

        lastAttemptedUrl = initialUrl
        syncCacheMode()
        webView.addJavascriptInterface(NativeNotificationBridge(), "MarketMitraAndroidNotifications")
        webView.addJavascriptInterface(NativeSurfaceBridge(), "MarketMitraAndroidSurface")
        webView.addJavascriptInterface(NativeAuthBridge(), "MarketMitraAndroidAuth")
        webView.addJavascriptInterface(OfflineBridge(), "MarketMitraOffline")

        // Reveal safety net so WebView never remains hidden on slow networks or non-app pages.
        mainHandler.postDelayed(revealFallbackRunnable, 2200)
        registerSystemBackHandler()
        webView.loadUrl(initialUrl)

        // Defer FCM token registration slightly so WebView starts fetching immediately on cold boot.
        webView.post {
            refreshFcmToken()
            MarketMitraMessagingService.tokenListener = { token ->
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString("fcm_token", token).apply()
                publishFcmToken(token)
            }
        }
    }

    private fun configureWebView() {
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100
            useWideViewPort = true
            loadWithOverviewMode = true
            if (!userAgentString.contains(APK_UA_TOKEN)) {
                userAgentString = "$userAgentString $APK_UA_TOKEN"
            }
        }
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false
        webView.isHapticFeedbackEnabled = false
        webView.setOnLongClickListener { true }
        webView.setOnCreateContextMenuListener { _, _, _ -> }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                return handleUrl(url)
            }

            @Deprecated("Deprecated in Java")
            @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                if (url.isNullOrBlank()) return false
                return handleUrl(url)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (url.isNullOrBlank() || url == "about:blank" || isOfflineUrl(url)) return
                hasMainFrameError = false
                if (isMarketMitraUrl(url)) {
                    lastAttemptedUrl = url
                    if (isDarkSurfaceUrl(url)) {
                        applySurfaceTheme(SURFACE_AUTH, persist = false)
                    }
                }
            }

            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                if (url.isNullOrBlank() || url == "about:blank" || isOfflineUrl(url)) return
                if (isMarketMitraUrl(url)) {
                    val isDark = isDarkSurfaceUrl(url)
                    if (isDark) {
                        applySurfaceTheme(SURFACE_AUTH, persist = true)
                        if (!hasRevealedWebView && !hasNotifiedReady) {
                            mainHandler.removeCallbacks(postLoadRevealRunnable)
                            mainHandler.postDelayed(postLoadRevealRunnable, 220)
                        }
                    } else if (hasRevealedWebView) {
                        // Never flip dark cold-start window to #F9FAFB before auth settles and WebView reveals.
                        applySurfaceTheme(SURFACE_APP, persist = true)
                    }
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (view == null || request?.isForMainFrame != true) return
                val failedUrl = request.url?.toString()
                handleMainFrameLoadError(view, failedUrl)
            }

            @Deprecated("Deprecated in Java")
            @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
            override fun onReceivedError(
                view: WebView?,
                errorCode: Int,
                description: String?,
                failingUrl: String?
            ) {
                if (view == null) return
                val normalizedFailed = failingUrl?.trimEnd('/')
                val isMainFrame =
                    failingUrl.isNullOrBlank() ||
                        normalizedFailed == lastAttemptedUrl.trimEnd('/') ||
                        normalizedFailed == view.url?.trimEnd('/') ||
                        normalizedFailed == view.originalUrl?.trimEnd('/')
                if (!isMainFrame) return
                handleMainFrameLoadError(view, failingUrl)
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                if (isOfflineUrl(url)) {
                    applySurfaceTheme(SURFACE_APP, persist = false)
                    revealWebView(animated = true)
                    return
                }
                if (!hasMainFrameError && !url.isNullOrBlank() && url != "about:blank") {
                    isShowingOffline = false
                    isRetrying = false
                    if (isDarkSurfaceUrl(url)) {
                        applySurfaceTheme(SURFACE_AUTH, persist = false)
                    }
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (view == null || url.isNullOrBlank()) return
                if (isOfflineUrl(url)) {
                    applySurfaceTheme(SURFACE_APP, persist = false)
                    revealWebView(animated = true)
                    return
                }
                if (hasMainFrameError || url == "about:blank") return
                isShowingOffline = false
                isRetrying = false
                if (isDarkSurfaceUrl(url)) {
                    applySurfaceTheme(SURFACE_AUTH, persist = true)
                }
                if (pendingHistoryClearAfterRecovery) {
                    pendingHistoryClearAfterRecovery = false
                    view.clearHistory()
                }
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString("fcm_token", "")?.let { token ->
                    if (token.isNotBlank()) publishFcmToken(token)
                }
                refreshFcmToken()
                publishPermissionState()
                view.evaluateJavascript(
                    """
                    (function () {
                      document.documentElement.setAttribute('data-apk', 'true');
                      var meta = document.querySelector('meta[name="viewport"]');
                      if (!meta) {
                        meta = document.createElement('meta');
                        meta.setAttribute('name', 'viewport');
                        document.head.appendChild(meta);
                      }
                      meta.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no');

                      if (!document.getElementById('mm-apk-native-lock')) {
                        var style = document.createElement('style');
                        style.id = 'mm-apk-native-lock';
                        style.textContent = 'html[data-apk="true"] { --mm-safe-top: 0px; --mm-safe-bottom: 0px; scroll-behavior: auto !important; } html, body { touch-action: pan-x pan-y; overscroll-behavior: none; -webkit-text-size-adjust: 100%; } html[data-auth-surface="dark"], html[data-auth-surface="dark"] body { background-color: #07130d !important; } html[data-apk="true"] #mm-boot-splash, html[data-apk="true"] [data-route-shell-skeleton="true"] { display: none !important; animation: none !important; } img, picture, svg { -webkit-user-drag: none; } @media (max-width: 767px) { html[data-apk="true"], html[data-apk="true"] body, html[data-apk="true"] body * { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; } html[data-apk="true"] input, html[data-apk="true"] textarea, html[data-apk="true"] [contenteditable="true"], html[data-apk="true"] [data-selectable="true"], html[data-apk="true"] [data-selectable="true"] * { -webkit-touch-callout: default; -webkit-user-select: text; user-select: text; } }';
                        document.head.appendChild(style);
                      }

                      if (!window.__mmApkZoomLocked) {
                        window.__mmApkZoomLocked = true;
                        var isAllowedSelection = function(node) {
                          var el = node && node.nodeType === 1 ? node : (node && node.parentElement);
                          if (!el || !el.closest) return false;
                          return Boolean(el.closest('input, textarea, [contenteditable="true"], [data-selectable="true"]'));
                        };
                        document.addEventListener('touchstart', function(e) {
                          if (e.touches && e.touches.length > 1) e.preventDefault();
                        }, { passive: false });
                        document.addEventListener('touchmove', function(e) {
                          if (e.touches && e.touches.length > 1) e.preventDefault();
                        }, { passive: false });
                        document.addEventListener('gesturestart', function(e) { e.preventDefault(); }, { passive: false });
                        document.addEventListener('gesturechange', function(e) { e.preventDefault(); }, { passive: false });
                        document.addEventListener('contextmenu', function(e) {
                          if (window.innerWidth < 768 && !isAllowedSelection(e.target)) {
                            e.preventDefault();
                          }
                        });
                        document.addEventListener('selectstart', function(e) {
                          if (window.innerWidth < 768 && !isAllowedSelection(e.target)) {
                            e.preventDefault();
                          }
                        });
                        document.addEventListener('dragstart', function(e) {
                          if (window.innerWidth < 768 && !isAllowedSelection(e.target)) {
                            e.preventDefault();
                          }
                        });
                      }
                    })();
                    """.trimIndent(),
                    null
                )
                if (!hasRevealedWebView && !hasNotifiedReady) {
                    mainHandler.removeCallbacks(postLoadRevealRunnable)
                    val delayMs = when {
                        isDarkSurfaceUrl(url) -> 180L
                        activeSurfaceMode == SURFACE_APP -> 280L
                        else -> 650L
                    }
                    mainHandler.postDelayed(postLoadRevealRunnable, delayMs)
                }
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            val request = DownloadManager.Request(Uri.parse(url))
            request.setMimeType(mimeType)
            request.addRequestHeader("User-Agent", userAgent)
            request.setTitle(URLUtil.guessFileName(url, contentDisposition, mimeType))
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, contentDisposition, mimeType))
            (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                val intents = mutableListOf<Intent>()
                createCameraImageUri()?.let { uri ->
                    cameraImageUri = uri
                    Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE).apply {
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                        putExtra(android.provider.MediaStore.EXTRA_OUTPUT, uri)
                    }.let { intents += it }
                }

                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = params.acceptTypes.firstOrNull()?.takeIf { it.isNotBlank() } ?: "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                }
                val chooser = Intent(Intent.ACTION_CHOOSER).apply {
                    putExtra(Intent.EXTRA_INTENT, contentIntent)
                    if (intents.isNotEmpty()) putExtra(Intent.EXTRA_INITIAL_INTENTS, intents.toTypedArray())
                }
                startActivityForResult(chooser, REQUEST_FILE_PICKER)
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.resources.any { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }) {
                    pendingPermissionRequest = request
                    requestPermissions(arrayOf(Manifest.permission.CAMERA), REQUEST_PERMISSIONS)
                } else {
                    request.deny()
                }
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                pendingGeolocationOrigin = origin
                pendingGeolocationCallback = callback
                val needsLocation = ContextCompat.checkSelfPermission(this@LauncherActivity, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
                if (needsLocation) {
                    ActivityCompat.requestPermissions(this@LauncherActivity, arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), REQUEST_PERMISSIONS)
                } else {
                    callback.invoke(origin, true, false)
                }
            }

            override fun onGeolocationPermissionsHidePrompt() {
                pendingGeolocationOrigin = null
                pendingGeolocationCallback = null
            }

            override fun onConsoleMessage(message: android.webkit.ConsoleMessage): Boolean = false
        }
    }

    private fun resolveInitialSurfaceMode(initialUrl: String): String {
        if (isDarkSurfaceUrl(initialUrl)) return SURFACE_AUTH
        val saved = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(PREF_SURFACE_MODE, SURFACE_AUTH)
        return if (saved == SURFACE_APP) SURFACE_APP else SURFACE_AUTH
    }

    private fun isDarkSurfaceUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val path = (Uri.parse(url).path ?: "").trimEnd('/')
        return path.isEmpty() ||
            path == "/auth" ||
            path.startsWith("/auth/") ||
            path == "/reset-password" ||
            path.startsWith("/reset-password/")
    }

    private fun applySurfaceTheme(mode: String, persist: Boolean) {
        val normalized = if (mode == SURFACE_AUTH) SURFACE_AUTH else SURFACE_APP
        val isDark = normalized == SURFACE_AUTH
        val color = if (isDark) AUTH_SURFACE_COLOR else APP_SURFACE_COLOR
        activeSurfaceMode = normalized
        window.setBackgroundDrawable(ColorDrawable(color))
        if (::rootContainer.isInitialized) {
            rootContainer.setBackgroundColor(color)
        }
        if (::startupLoader.isInitialized) {
            startupLoader.setBackgroundColor(color)
            val baseTextColor = if (isDark) 0xFFF8FAFC.toInt() else 0xFF0F172A.toInt()
            val accentColor = if (isDark) 0xFF34D399.toInt() else 0xFF15803D.toInt()
            val brandText = SpannableString("MarketMitra").apply {
                setSpan(ForegroundColorSpan(baseTextColor), 0, 6, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                setSpan(ForegroundColorSpan(accentColor), 6, 11, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            startupBrand.text = brandText
            startupSpinner.indeterminateTintList = ColorStateList.valueOf(accentColor)
        }
        if (::webView.isInitialized) {
            webView.setBackgroundColor(color)
        }
        if (::insetsController.isInitialized) {
            insetsController.isAppearanceLightStatusBars = !isDark
            insetsController.isAppearanceLightNavigationBars = !isDark
        }
        if (persist) {
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(PREF_SURFACE_MODE, normalized)
                .apply()
        }
    }

    private fun revealWebView(animated: Boolean) {
        if (hasRevealedWebView) return
        hasRevealedWebView = true
        mainHandler.removeCallbacks(revealFallbackRunnable)
        mainHandler.removeCallbacks(postLoadRevealRunnable)
        runOnUiThread {
            webView.visibility = View.VISIBLE
            if (animated) {
                webView.animate().alpha(1f).setDuration(80L).start()
                if (::startupLoader.isInitialized && startupLoader.visibility == View.VISIBLE) {
                    startupLoader.animate()
                        .alpha(0f)
                        .setDuration(80L)
                        .withEndAction { startupLoader.visibility = View.GONE }
                        .start()
                }
            } else {
                webView.alpha = 1f
                if (::startupLoader.isInitialized) {
                    startupLoader.visibility = View.GONE
                }
            }
        }
    }

    private fun handleUrl(url: String): Boolean {
        if (url == OFFLINE_RETRY_URL) {
            retryLoad(auto = false)
            return true
        }
        if (isOfflineUrl(url)) return false
        val uri = Uri.parse(url)
        if (isAuthCallbackUri(uri)) {
            deliverOAuthCallbackToWebView(uri)
            return true
        }
        if (isSupabaseOAuthAuthorizeUrl(uri)) {
            openOAuthInCustomTab(wrapForApkOAuthRelay(url))
            return true
        }
        if (isMarketMitraUrl(url)) return false
        if (uri.scheme == "mailto" || uri.scheme == "tel") {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
            return true
        }
        return try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    private fun isAuthCallbackUri(uri: Uri?): Boolean {
        return uri?.scheme == AUTH_CALLBACK_SCHEME && uri.host == AUTH_CALLBACK_HOST
    }

    private fun isSupabaseOAuthAuthorizeUrl(uri: Uri?): Boolean {
        if (uri == null || uri.scheme != "https") return false
        val host = uri.host ?: return false
        val path = uri.path ?: return false
        return host.endsWith(".supabase.co") && path.startsWith("/auth/v1/authorize")
    }

    private fun wrapForApkOAuthRelay(oauthUrl: String): String {
        return Uri.parse(AUTH_URL)
            .buildUpon()
            .appendQueryParameter("apk_oauth_start", oauthUrl)
            .build()
            .toString()
    }

    private fun buildWebAuthCallbackUrl(callbackUri: Uri): String {
        val builder = Uri.parse(AUTH_URL).buildUpon()
        for (name in callbackUri.queryParameterNames) {
            if (name == "apk_auth" || name == "apk_oauth_start") continue
            callbackUri.getQueryParameter(name)?.let { value ->
                builder.appendQueryParameter(name, value)
            }
        }
        callbackUri.encodedFragment?.takeIf { it.isNotBlank() }?.let { fragment ->
            builder.encodedFragment(fragment)
        }
        return builder.build().toString()
    }

    private fun parseQueryStringParams(raw: String?): Map<String, String> {
        if (raw.isNullOrBlank()) return emptyMap()
        val result = LinkedHashMap<String, String>()
        for (pair in raw.split("&")) {
            if (pair.isBlank()) continue
            val idx = pair.indexOf('=')
            val key = if (idx >= 0) Uri.decode(pair.substring(0, idx)) else Uri.decode(pair)
            val value = if (idx >= 0) Uri.decode(pair.substring(idx + 1)) else ""
            if (key.isNotBlank()) {
                result[key] = value
            }
        }
        return result
    }

    private fun deliverOAuthCallbackToWebView(callbackUri: Uri) {
        mainHandler.removeCallbacks(oauthCancelNotifyRunnable)
        isAwaitingOAuthCallback = false

        val fragmentParams = parseQueryStringParams(callbackUri.encodedFragment)
        val queryParams = parseQueryStringParams(callbackUri.encodedQuery)
        val accessToken = fragmentParams["access_token"] ?: queryParams["access_token"]
        val refreshToken = fragmentParams["refresh_token"] ?: queryParams["refresh_token"]
        val code = queryParams["code"] ?: fragmentParams["code"]
        val error = fragmentParams["error"] ?: queryParams["error"]
        val errorDescription =
            fragmentParams["error_description"] ?: queryParams["error_description"]

        val fallbackUrl = buildWebAuthCallbackUrl(callbackUri)
        val payload = JSONObject().apply {
            if (!accessToken.isNullOrBlank()) put("accessToken", accessToken)
            if (!refreshToken.isNullOrBlank()) put("refreshToken", refreshToken)
            if (!code.isNullOrBlank()) put("code", code)
            if (!error.isNullOrBlank()) put("error", error)
            if (!errorDescription.isNullOrBlank()) put("errorDescription", errorDescription)
        }.toString()

        runOnUiThread {
            if (isShowingOffline) {
                hasMainFrameError = false
                isShowingOffline = false
                webView.loadUrl(fallbackUrl)
                return@runOnUiThread
            }
            val script = """
                (function () {
                  if (typeof window.__mmCompleteApkOAuth === 'function') {
                    window.__mmCompleteApkOAuth($payload);
                    return 'handled';
                  }
                  return 'unhandled';
                })();
            """.trimIndent()
            webView.evaluateJavascript(script) { result ->
                if (result == null || !result.contains("handled")) {
                    webView.loadUrl(fallbackUrl)
                }
            }
        }
    }

    private fun resolveCustomTabsPackage(): String? {
        val preferredPackages = listOf(
            "com.android.chrome",
            "com.chrome.beta",
            "com.chrome.dev",
            "com.sec.android.app.sbrowser",
            "com.microsoft.emmx",
            "org.mozilla.firefox"
        )
        val serviceIntent = Intent("android.support.customtabs.action.CustomTabsService")
        for (pkg in preferredPackages) {
            serviceIntent.setPackage(pkg)
            if (packageManager.resolveService(serviceIntent, 0) != null) {
                return pkg
            }
        }
        return null
    }

    private fun openOAuthInCustomTab(url: String) {
        val uri = Uri.parse(url)
        if (uri.scheme != "https") return
        mainHandler.removeCallbacks(oauthCancelNotifyRunnable)
        isAwaitingOAuthCallback = true

        val customTabIntent = Intent(Intent.ACTION_VIEW, uri).apply {
            val extras = Bundle().apply {
                putBinder("android.support.customtabs.extra.SESSION", null)
            }
            putExtras(extras)
            putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", AUTH_SURFACE_COLOR)
            putExtra("androidx.browser.customtabs.extra.NAVIGATION_BAR_COLOR", AUTH_SURFACE_COLOR)
            putExtra("android.support.customtabs.extra.SHARE_MENU_ITEM", false)
            putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 0)
            putExtra("android.support.customtabs.extra.ENABLE_URLBAR_HIDING", true)
        }

        val customTabPkg = resolveCustomTabsPackage()
        if (customTabPkg != null) {
            customTabIntent.setPackage(customTabPkg)
        }

        try {
            startActivity(customTabIntent)
        } catch (_: ActivityNotFoundException) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
            } catch (_: ActivityNotFoundException) {
                isAwaitingOAuthCallback = false
            }
        }
    }

    private fun isOfflineUrl(url: String?): Boolean {
        return !url.isNullOrBlank() && url.startsWith(OFFLINE_BASE_URL)
    }

    private fun isMarketMitraUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val uri = Uri.parse(url)
        return uri.scheme == "https" && (uri.host == "marketmitra.app" || uri.host?.endsWith(".marketmitra.app") == true)
    }

    private fun resolveNotificationTargetUrl(intent: Intent?): String? {
        val raw = intent?.getStringExtra("url")?.trim() ?: return null
        if (raw.isEmpty()) return null
        val candidate = if (raw.startsWith("/")) "https://www.marketmitra.app$raw" else raw
        return candidate.takeIf { isMarketMitraUrl(it) }
    }

    private fun createCameraImageUri(): Uri? {
        val directory = File(cacheDir, "camera")
        if (!directory.exists()) directory.mkdirs()
        val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        val file = File(directory, "MarketMitra_${timestamp}.jpg")
        return FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
    }

    private inner class NativeAuthBridge {
        @JavascriptInterface
        fun startOAuth(url: String?) {
            if (url.isNullOrBlank()) return
            val uri = Uri.parse(url)
            if (!isMarketMitraUrl(url) && !isSupabaseOAuthAuthorizeUrl(uri)) return
            val launchUrl = if (isSupabaseOAuthAuthorizeUrl(uri)) wrapForApkOAuthRelay(url) else url
            runOnUiThread {
                openOAuthInCustomTab(launchUrl)
            }
        }
    }

    private inner class NativeSurfaceBridge {
        @JavascriptInterface
        fun setSurface(mode: String?) {
            val normalized = if (mode == SURFACE_AUTH) SURFACE_AUTH else SURFACE_APP
            runOnUiThread {
                applySurfaceTheme(normalized, persist = true)
            }
        }

        @JavascriptInterface
        fun notifyReady(mode: String?) {
            val normalized = if (mode == SURFACE_AUTH) SURFACE_AUTH else SURFACE_APP
            hasNotifiedReady = true
            runOnUiThread {
                applySurfaceTheme(normalized, persist = true)
                revealWebView(animated = true)
            }
        }
    }

    private inner class OfflineBridge {
        @JavascriptInterface
        fun retry() {
            runOnUiThread {
                retryLoad(auto = false)
            }
        }
    }

    private inner class NativeNotificationBridge {
        @JavascriptInterface
        fun requestPermission() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    ContextCompat.checkSelfPermission(this@LauncherActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putBoolean(PREF_NOTIFICATION_PERMISSION_ASKED, true)
                        .apply()
                    ActivityCompat.requestPermissions(this@LauncherActivity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATION_PERMISSION)
                } else {
                    NotificationChannels.createAll(this@LauncherActivity)
                    publishPermissionState()
                    refreshFcmToken()
                }
            }
        }

        @JavascriptInterface
        fun getPermissionStatus(): String = getNativePermissionState()

        @JavascriptInterface
        fun openNotificationSettings() {
            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            }
            runOnUiThread {
                try {
                    startActivity(intent)
                } catch (_: ActivityNotFoundException) {
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                }
            }
        }

        @JavascriptInterface
        fun getFcmToken(): String = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString("fcm_token", "") ?: ""

        @JavascriptInterface
        fun setSoundPreference(sound: String) {
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString("sound", sound).apply()
            NotificationChannels.createAll(this@LauncherActivity, sound)
        }

        @JavascriptInterface
        fun previewSound(sound: String) {
            val safeSound = if (sound == "soft") "soft" else "signature"
            NotificationChannels.createAll(this@LauncherActivity, safeSound)
            val resourceId = if (safeSound == "soft") R.raw.market_mitra_soft else R.raw.market_mitra_signature
            val player = MediaPlayer.create(this@LauncherActivity, resourceId)
            player?.setOnCompletionListener { it.release() }
            player?.start()
        }
    }

    private fun refreshFcmToken(retryCount: Int = 0) {
        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { token ->
                if (token.isNullOrBlank()) return@addOnSuccessListener
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString("fcm_token", token).apply()
                publishFcmToken(token)
            }
            .addOnFailureListener { error ->
                android.util.Log.w("MarketMitraFCM", "FCM token fetch failed (attempt=${retryCount + 1}): ${error.javaClass.simpleName}")
                if (retryCount < 2) {
                    mainHandler.postDelayed({ refreshFcmToken(retryCount + 1) }, 3000L * (retryCount + 1))
                }
            }
    }

    private fun publishFcmToken(token: String) {
        val escaped = token.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "")
        runOnUiThread {
            if (isShowingOffline) return@runOnUiThread
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('marketmitra:fcm-token',{detail:{token:\"$escaped\"}}));",
                null
            )
        }
    }

    private fun publishPermissionState() {
        val state = getNativePermissionStatus()
        runOnUiThread {
            if (isShowingOffline) return@runOnUiThread
            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('marketmitra:notification-permission',{detail:{state:\"$state\"}}));", null)
        }
    }

    private fun getNativePermissionState(): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) {
                return if (NotificationManagerCompat.from(this).areNotificationsEnabled()) {
                    "granted"
                } else {
                    "global-disabled"
                }
            }
            val askedBefore = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getBoolean(PREF_NOTIFICATION_PERMISSION_ASKED, false)
            val canPrompt = !askedBefore || ActivityCompat.shouldShowRequestPermissionRationale(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            )
            return if (canPrompt) "default" else "denied"
        }
        return if (NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            "granted"
        } else {
            "global-disabled"
        }
    }

    private fun getNativePermissionStatus(): String = getNativePermissionState()

    private fun isNetworkAvailable(): Boolean {
        val cm = connectivityManager
            ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager).also {
                connectivityManager = it
            }
            ?: return true
        val activeNetwork = cm.activeNetwork ?: return false
        val capabilities = cm.getNetworkCapabilities(activeNetwork) ?: return false
        return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun syncCacheMode() {
        webView.settings.cacheMode = if (isNetworkAvailable()) {
            WebSettings.LOAD_DEFAULT
        } else {
            WebSettings.LOAD_CACHE_ELSE_NETWORK
        }
    }

    private fun registerNetworkObserver() {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        connectivityManager = cm
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread {
                    if (isShowingOffline) {
                        updateOfflineStatus("Connection restored. Reconnecting…", busy = true, buttonLabel = "Reconnecting…")
                        mainHandler.removeCallbacks(autoRetryRunnable)
                        mainHandler.postDelayed(autoRetryRunnable, 450)
                    } else {
                        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
                    }
                }
            }
        }
        networkCallback = callback
        try {
            cm.registerDefaultNetworkCallback(callback)
        } catch (_: Exception) {
            networkCallback = null
        }
    }

    private fun handleMainFrameLoadError(view: WebView, failedUrl: String?) {
        if (isOfflineUrl(failedUrl)) return
        if (isMarketMitraUrl(failedUrl)) {
            lastAttemptedUrl = failedUrl!!
        }
        hasMainFrameError = true
        isShowingOffline = true
        isRetrying = false
        pendingHistoryClearAfterRecovery = true

        val now = System.currentTimeMillis()
        if (now - lastOfflineRenderAtMs < 250L) {
            return
        }
        lastOfflineRenderAtMs = now

        view.stopLoading()
        runOnUiThread {
            loadOfflineHtml(view)
        }
    }

    private fun loadOfflineHtml(view: WebView) {
        view.loadDataWithBaseURL(
            OFFLINE_BASE_URL,
            buildOfflineHtml(),
            "text/html",
            "UTF-8",
            null
        )
    }

    private fun updateOfflineStatus(message: String, busy: Boolean, buttonLabel: String = "Retry") {
        val escapedMessage = message.replace("\\", "\\\\").replace("'", "\\'")
        val escapedLabel = buttonLabel.replace("\\", "\\\\").replace("'", "\\'")
        runOnUiThread {
            if (!isShowingOffline) return@runOnUiThread
            webView.evaluateJavascript(
                "window.__mmSetOfflineStatus && window.__mmSetOfflineStatus('$escapedMessage', $busy, '$escapedLabel');",
                null
            )
        }
    }

    private fun retryLoad(auto: Boolean) {
        mainHandler.removeCallbacks(autoRetryRunnable)
        if (isRetrying) return
        if (!isNetworkAvailable()) {
            updateOfflineStatus(
                "Still offline. Check mobile data or Wi-Fi and try again.",
                busy = false,
                buttonLabel = "Retry"
            )
            return
        }
        isRetrying = true
        updateOfflineStatus(
            "Connecting to MarketMitra…",
            busy = true,
            buttonLabel = if (auto) "Reconnecting…" else "Retrying…"
        )
        hasMainFrameError = false
        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
        webView.loadUrl(lastAttemptedUrl)
    }

    private fun buildOfflineHtml(): String = """
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, viewport-fit=cover" />
          <title>MarketMitra — Offline</title>
          <style>
            * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; }
            html, body {
              margin: 0;
              padding: 0;
              width: 100%;
              min-height: 100%;
              background: #f9fafb;
              color: #0f172a;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
              overscroll-behavior: none;
              touch-action: manipulation;
            }
            body {
              min-height: 100dvh;
              display: flex;
              align-items: center;
              justify-content: center;
              padding: 28px 24px;
            }
            .wrap {
              width: 100%;
              max-width: 340px;
              display: flex;
              flex-direction: column;
              align-items: center;
              text-align: center;
            }
            .badge-icon {
              width: 80px;
              height: 80px;
              border-radius: 24px;
              background: #ffffff;
              border: 1px solid rgba(15, 23, 42, 0.08);
              box-shadow: 0 12px 28px -8px rgba(15, 23, 42, 0.12), 0 4px 10px -4px rgba(20, 83, 45, 0.10);
              display: grid;
              place-items: center;
              padding: 12px;
            }
            .pill {
              margin-top: 20px;
              display: inline-flex;
              align-items: center;
              gap: 6px;
              padding: 5px 12px;
              border-radius: 9999px;
              background: #ecfdf5;
              border: 1px solid rgba(20, 83, 45, 0.14);
              color: #14532d;
              font-size: 11px;
              font-weight: 700;
              letter-spacing: 0.08em;
              text-transform: uppercase;
            }
            .dot {
              width: 6px;
              height: 6px;
              border-radius: 9999px;
              background: #15803d;
            }
            h1 {
              margin: 14px 0 0;
              font-size: 22px;
              font-weight: 800;
              letter-spacing: -0.02em;
              color: #0f172a;
            }
            p.desc {
              margin: 10px 0 0;
              font-size: 14px;
              line-height: 1.55;
              color: #475569;
            }
            button.retry {
              margin-top: 26px;
              min-width: 192px;
              height: 48px;
              padding: 0 28px;
              border: none;
              border-radius: 16px;
              background: linear-gradient(135deg, #15803d 0%, #14532d 100%);
              color: #ffffff;
              font-size: 15px;
              font-weight: 700;
              letter-spacing: -0.01em;
              box-shadow: 0 10px 22px -8px rgba(20, 83, 45, 0.45);
              cursor: pointer;
              transition: transform 120ms ease, opacity 120ms ease;
            }
            button.retry:active {
              transform: scale(0.97);
            }
            button.retry:disabled {
              opacity: 0.72;
            }
            p.status {
              margin: 14px 0 0;
              min-height: 18px;
              font-size: 12px;
              line-height: 1.45;
              color: #64748b;
            }
          </style>
        </head>
        <body>
          <main class="wrap">
            <div class="badge-icon" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="56" height="56" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="mmg" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#16a34a" />
                    <stop offset="100%" stop-color="#14532d" />
                  </linearGradient>
                </defs>
                <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#mmg)" />
                <path d="M32 34c0-9 5-16 14-18-1 9-6 15-14 17z" fill="#ffffff" />
                <path d="M31 35c0-7-4-12-11-14 1 7 5 12 11 14z" fill="#dcfce7" />
                <path d="M16 47l9-8 7 5 14-13" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
                <path d="M40 31h7v7" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </div>
            <div class="pill"><span class="dot"></span>No Internet</div>
            <h1>You're offline</h1>
            <p class="desc">MarketMitra needs an internet connection to load live market rates and farm weather. Check your mobile data or Wi-Fi and try again.</p>
            <button id="retryBtn" class="retry" type="button">Retry</button>
            <p id="statusText" class="status">We'll reconnect automatically when internet returns.</p>
          </main>
          <script>
            (function () {
              var btn = document.getElementById('retryBtn');
              var statusEl = document.getElementById('statusText');
              window.__mmSetOfflineStatus = function (msg, busy, label) {
                if (statusEl && typeof msg === 'string') statusEl.textContent = msg;
                if (btn) {
                  btn.disabled = Boolean(busy);
                  if (typeof label === 'string') btn.textContent = label;
                }
              };
              function triggerRetry() {
                window.__mmSetOfflineStatus('Checking connection…', true, 'Retrying…');
                if (window.MarketMitraOffline && typeof window.MarketMitraOffline.retry === 'function') {
                  window.MarketMitraOffline.retry();
                } else {
                  window.location.href = '$OFFLINE_RETRY_URL';
                }
              }
              if (btn) btn.addEventListener('click', triggerRetry);
              window.addEventListener('online', function () {
                window.__mmSetOfflineStatus('Connection restored. Reconnecting…', true, 'Reconnecting…');
                setTimeout(triggerRetry, 350);
              });
            })();
          </script>
        </body>
        </html>
    """.trimIndent()

    override fun onPause() {
        webView.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        syncCacheMode()
        if (isShowingOffline) {
            if (isNetworkAvailable()) {
                retryLoad(auto = true)
            }
            return
        }
        if (isAwaitingOAuthCallback) {
            mainHandler.removeCallbacks(oauthCancelNotifyRunnable)
            mainHandler.postDelayed(oauthCancelNotifyRunnable, 350)
        }
        publishPermissionState()
        refreshFcmToken()
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        val uri = intent?.data
        if (isAuthCallbackUri(uri)) {
            deliverOAuthCallbackToWebView(uri!!)
            return
        }
        val targetUrl = uri?.toString()?.takeIf { isMarketMitraUrl(it) }
            ?: resolveNotificationTargetUrl(intent)
            ?: return
        lastAttemptedUrl = targetUrl
        if (isShowingOffline || targetUrl != webView.url) {
            syncCacheMode()
            hasMainFrameError = false
            isRetrying = false
            webView.loadUrl(targetUrl)
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_FILE_PICKER) {
            val results = when {
                resultCode != RESULT_OK -> null
                data?.clipData != null -> Array(data.clipData!!.itemCount) { data.clipData!!.getItemAt(it).uri }
                data?.data != null -> arrayOf(data.data!!)
                resultCode == RESULT_OK && cameraImageUri != null -> arrayOf(cameraImageUri!!)
                else -> null
            }
            filePathCallback?.onReceiveValue(results)
            filePathCallback = null
            cameraImageUri = null
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_NOTIFICATION_PERMISSION) {
            NotificationChannels.createAll(this)
            publishPermissionState()
            refreshFcmToken()
            return
        }
        if (requestCode != REQUEST_PERMISSIONS) return
        val granted = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
        pendingPermissionRequest?.let { if (granted) it.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else it.deny() }
        pendingPermissionRequest = null
        pendingGeolocationCallback?.let { pendingGeolocationOrigin?.let { origin -> it.invoke(origin, granted, false) } }
        pendingGeolocationOrigin = null
        pendingGeolocationCallback = null
    }

    private fun registerSystemBackHandler() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val callback = OnBackInvokedCallback {
                handleSystemBack()
            }
            backInvokedCallback = callback
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                callback
            )
        }
    }

    private fun tryWebViewGoBack(): Boolean {
        val backList = webView.copyBackForwardList()
        val prevIndex = backList.currentIndex - 1
        val prevUrl = if (prevIndex >= 0) backList.getItemAtIndex(prevIndex)?.url else null
        val prevIsOffline = prevUrl == null || prevUrl == "about:blank" || isOfflineUrl(prevUrl)
        if (webView.canGoBack() && !prevIsOffline) {
            webView.goBack()
            return true
        }
        return false
    }

    private fun handleExitAtRoot() {
        val now = System.currentTimeMillis()
        if (now - lastBackPressAtMs <= EXIT_CONFIRM_WINDOW_MS) {
            exitToast?.cancel()
            finish()
            return
        }
        lastBackPressAtMs = now
        exitToast?.cancel()
        exitToast = Toast.makeText(this, "Press back again to exit", Toast.LENGTH_SHORT).also {
            it.show()
        }
    }

    private fun handleSystemBack() {
        if (isShowingOffline) {
            handleExitAtRoot()
            return
        }

        val script = """
            (function () {
              try {
                if (typeof window.__mmHandleAndroidBack === 'function') {
                  return window.__mmHandleAndroidBack();
                }
              } catch (_e) {}
              return 'unhandled';
            })();
        """.trimIndent()

        webView.evaluateJavascript(script) { rawResult ->
            val outcome = rawResult?.trim()?.trim('"')
            when (outcome) {
                "handled" -> Unit
                "root" -> handleExitAtRoot()
                else -> {
                    if (!tryWebViewGoBack()) {
                        handleExitAtRoot()
                    }
                }
            }
        }
    }

    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        handleSystemBack()
    }

    override fun onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            (backInvokedCallback as? OnBackInvokedCallback)?.let { callback ->
                try {
                    onBackInvokedDispatcher.unregisterOnBackInvokedCallback(callback)
                } catch (_: Exception) {
                    // Ignore if already unregistered.
                }
            }
        }
        backInvokedCallback = null
        exitToast?.cancel()
        exitToast = null
        mainHandler.removeCallbacks(autoRetryRunnable)
        mainHandler.removeCallbacks(revealFallbackRunnable)
        mainHandler.removeCallbacks(postLoadRevealRunnable)
        mainHandler.removeCallbacks(oauthCancelNotifyRunnable)
        networkCallback?.let { callback ->
            try {
                connectivityManager?.unregisterNetworkCallback(callback)
            } catch (_: Exception) {
                // Ignore if already unregistered.
            }
        }
        networkCallback = null
        MarketMitraMessagingService.tokenListener = null
        webView.stopLoading()
        webView.destroy()
        super.onDestroy()
    }
}
