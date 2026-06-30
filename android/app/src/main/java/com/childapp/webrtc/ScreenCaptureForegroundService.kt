package com.childapp.webrtc

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import com.childapp.MainActivity
import com.childapp.R

class ScreenCaptureForegroundService : Service() {

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    return try {
      val notification = buildNotification()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }

      dispatchStartResult(null)
      START_NOT_STICKY
    } catch (error: Throwable) {
      dispatchStartResult(error)
      stopSelf(startId)
      START_NOT_STICKY
    }
  }

  override fun onDestroy() {
    markStopped()
    dispatchStartResult(IllegalStateException("Screen capture foreground service stopped."))
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }

    val channel =
        NotificationChannel(
            CHANNEL_ID,
            getString(R.string.screen_capture_notification_channel),
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
          description = getString(R.string.screen_capture_notification_channel_description)
        }

    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(channel)
  }

  private fun buildNotification(): Notification {
    val launchIntent =
        Intent(this, MainActivity::class.java).apply {
          flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
    val pendingIntentFlags =
        PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
              PendingIntent.FLAG_IMMUTABLE
            } else {
              0
            }
    val contentIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingIntentFlags)
    val builder =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          Notification.Builder(this, CHANNEL_ID)
        } else {
          Notification.Builder(this)
        }

    return builder
        .setSmallIcon(R.drawable.ic_notification)
        .setContentTitle(getString(R.string.screen_capture_notification_title))
        .setContentText(getString(R.string.screen_capture_notification_text))
        .setContentIntent(contentIntent)
        .setOngoing(true)
        .setCategory(Notification.CATEGORY_SERVICE)
        .build()
  }

  companion object {
    private const val CHANNEL_ID = "screen_capture"
    private const val NOTIFICATION_ID = 2001
    private const val START_TIMEOUT_MS = 5000L

    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()
    private val pendingStartCallbacks = mutableListOf<(Throwable?) -> Unit>()

    private var isRunningInForeground = false

    fun start(context: Context, onStarted: (Throwable?) -> Unit) {
      synchronized(lock) {
        if (isRunningInForeground) {
          mainHandler.post { onStarted(null) }
          return
        }
        pendingStartCallbacks.add(onStarted)
      }

      mainHandler.postDelayed(
          {
            val timedOutCallbacks =
                synchronized(lock) {
                  if (isRunningInForeground || pendingStartCallbacks.isEmpty()) {
                    emptyList()
                  } else {
                    pendingStartCallbacks.toList().also { pendingStartCallbacks.clear() }
                  }
                }

            timedOutCallbacks.forEach { callback ->
              callback(IllegalStateException("Timed out starting screen capture foreground service."))
            }
          },
          START_TIMEOUT_MS,
      )

      try {
        val appContext = context.applicationContext
        val intent = Intent(appContext, ScreenCaptureForegroundService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          appContext.startForegroundService(intent)
        } else {
          appContext.startService(intent)
        }
      } catch (error: Throwable) {
        dispatchStartResult(error)
      }
    }

    fun stop(context: Context) {
      markStopped()
      dispatchStartResult(IllegalStateException("Screen capture foreground service stopped."))

      try {
        context.applicationContext.stopService(
            Intent(context.applicationContext, ScreenCaptureForegroundService::class.java),
        )
      } catch (_: Throwable) {
        // Service may already be gone during teardown.
      }
    }

    private fun dispatchStartResult(error: Throwable?) {
      val callbacks =
          synchronized(lock) {
            if (error == null) {
              isRunningInForeground = true
            }
            pendingStartCallbacks.toList().also { pendingStartCallbacks.clear() }
          }

      callbacks.forEach { callback ->
        mainHandler.post { callback(error) }
      }
    }

    private fun markStopped() {
      synchronized(lock) {
        isRunningInForeground = false
      }
    }
  }
}
