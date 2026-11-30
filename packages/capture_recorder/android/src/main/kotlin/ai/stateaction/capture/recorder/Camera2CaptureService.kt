package ai.stateaction.capture.recorder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder

/** Holds camera access while a user-started take is active or being finalized. */
class Camera2CaptureService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Camera recording", NotificationManager.IMPORTANCE_LOW))
        val openApp = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val notice = Notification.Builder(this, CHANNEL)
            .setContentTitle("Recording in StateAction")
            .setContentText("Open the collector to stop and save.")
            .setSmallIcon(android.R.drawable.presence_video_online)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setContentIntent(openApp)
            .build()
        startForeground(NOTIFICATION_ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA)
        return START_NOT_STICKY
    }

    private companion object {
        const val CHANNEL = "stateaction.capture"
        const val NOTIFICATION_ID = 139
    }
}
