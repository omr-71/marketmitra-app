package app.marketmitra.android

import android.Manifest
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.Locale

class MarketMitraMessagingService : FirebaseMessagingService() {
    companion object {
        private const val TAG = "MarketMitraFCM"
        var tokenListener: ((String) -> Unit)? = null
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        val category = data["category"] ?: "general"
        val title = message.notification?.title ?: data["title"] ?: getString(R.string.appName)
        val body = message.notification?.body ?: data["body"] ?: ""
        val rawTarget = (data["url"] ?: "/notifications").trim()
        val fullTargetUrl = if (rawTarget.startsWith("https://")) {
            rawTarget
        } else {
            val normalizedPath = if (rawTarget.startsWith("/")) rawTarget else "/$rawTarget"
            "https://www.marketmitra.app$normalizedPath"
        }
        val sound = data["sound"] ?: "signature"

        NotificationChannels.createAll(applicationContext, sound)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            Log.w(TAG, "Skipping notification display: POST_NOTIFICATIONS not granted")
            return
        }

        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(fullTargetUrl)).apply {
            setPackage(packageName)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            this,
            fullTargetUrl.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(this, NotificationChannels.forCategory(category, sound))
            .setSmallIcon(R.drawable.ic_notification_icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pending)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setGroup("market_mitra_${category.lowercase(Locale.ROOT)}")
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)

        val largeIcon = try {
            BitmapFactory.decodeResource(resources, R.mipmap.ic_launcher)
        } catch (_: Exception) {
            null
        }
        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon)
        }

        val notificationId = (data["notification_id"] ?: (fullTargetUrl + title)).hashCode()
        try {
            NotificationManagerCompat.from(this).notify(notificationId, builder.build())
        } catch (error: SecurityException) {
            Log.w(TAG, "Notification display blocked by OS permission: ${error.javaClass.simpleName}")
        }
    }

    override fun onNewToken(token: String) {
        getSharedPreferences("market_mitra_native", MODE_PRIVATE)
            .edit().putString("fcm_token", token).apply()
        tokenListener?.invoke(token)
    }
}
