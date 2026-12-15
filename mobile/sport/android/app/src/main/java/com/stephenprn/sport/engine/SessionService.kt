package com.stephenprn.sport.engine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.stephenprn.sport.BuildConfig
import com.stephenprn.sport.MainActivity
import com.stephenprn.sport.R

/**
 * The session running, kept by the phone while the app is closed: a foreground service whose
 * notification shows the session's time counting by itself (Android's chronometer), and during a rest
 * its countdown with « +15 s » and « Passer ». Through a rest it holds the phone awake (a partial wake
 * lock, a rest is minutes long), so its end comes on time in a pocket; at its end `RestAlert` says it,
 * the flash step a heads-up that lights the screen. No session in the plan, it stops.
 */
class SessionService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var alert: RestAlert? = null
  private var alertedFor = 0L
  private var wake: PowerManager.WakeLock? = null

  private val restOver = Runnable { onRestOver() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    live = this
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = if (handle(intent?.action)) START_STICKY else START_NOT_STICKY

  /** What was asked (a new plan, a button, quiet), then the plan followed; false once no session runs and the service stopped. */
  private fun handle(action: String?): Boolean {
    val store = EngineStore(this)
    when (action) {
      ACTION_NUDGE, ACTION_SKIP -> store.plan()?.let { plan ->
        val endsAt =
            if (action == ACTION_SKIP || plan.restEndsAt <= 0) 0L
            else maxOf(System.currentTimeMillis(), plan.restEndsAt + plan.nudge * 1000L)
        // The set it followed is kept, skipped too: the app tells this rest from another by it.
        val moved = plan.copy(restEndsAt = endsAt, restStartedAt = if (endsAt == 0L) 0L else plan.restStartedAt)
        store.save(moved)
        quiet()
        EngineEvents.emit("rest", endsAt)
      }
      ACTION_QUIET -> quiet()
    }
    val plan = store.plan()
    if (plan == null) {
      stopEverything()
      return false
    }
    show(plan)
    arm(plan)
    return true
  }

  override fun onDestroy() {
    if (live === this) live = null
    handler.removeCallbacks(restOver)
    alert?.stop()
    release()
    super.onDestroy()
  }

  private fun show(plan: EnginePlan) {
    channels(this, plan.words)
    val notification = notification(plan)
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
    try {
      ServiceCompat.startForeground(this, ID_SESSION, notification, type)
    } catch (_: Exception) {
      // Android refused a foreground service now (started from the background): the app shows the rest itself.
      NotificationManagerCompat.from(this).let { manager ->
        try {
          manager.notify(ID_SESSION, notification)
        } catch (_: SecurityException) {}
      }
    }
  }

  private fun notification(plan: EnginePlan): Notification {
    val resting = plan.restEndsAt > System.currentTimeMillis()
    val builder =
        NotificationCompat.Builder(this, CHANNEL_SESSION)
            .setSmallIcon(R.drawable.ic_stat_sport)
            .setContentTitle(plan.title)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setContentIntent(open(this, plan.sessionId))
    if (resting) {
      builder
          .setContentText(plan.words.resting)
          .setChronometerCountDown(true)
          .setWhen(plan.restEndsAt)
          .addAction(0, plan.words.add, action(this, ACTION_NUDGE))
          .addAction(0, plan.words.skip, action(this, ACTION_SKIP))
    } else {
      builder.setContentText(plan.words.session).setWhen(plan.startedAt)
    }
    return builder.build()
  }

  /** The rest's end armed (the phone kept awake until then), or said now when it came while nothing ran. */
  private fun arm(plan: EnginePlan) {
    handler.removeCallbacks(restOver)
    val now = System.currentTimeMillis()
    if (plan.restEndsAt <= 0) {
      quiet()
      release()
      return
    }
    if (plan.restEndsAt > now) {
      if (alertedFor != plan.restEndsAt) quiet()
      hold(plan.restEndsAt - now + 60_000L)
      handler.postDelayed(restOver, plan.restEndsAt - now)
    } else if (alertedFor != plan.restEndsAt && now - plan.restEndsAt < 30_000L) {
      onRestOver()
    }
  }

  private fun onRestOver() {
    val plan = EngineStore(this).plan() ?: return
    if (plan.restEndsAt <= 0 || alertedFor == plan.restEndsAt) return
    alertedFor = plan.restEndsAt
    show(plan)
    alert?.stop()
    EngineEvents.emit("alert", plan.restEndsAt)
    alert =
        RestAlert(
                this,
                plan.alert,
                plan.restEndsAt,
                onFlash = { on -> if (on) headsUp(plan) else NotificationManagerCompat.from(this).cancel(ID_ALERT) },
                onDone = {
                  NotificationManagerCompat.from(this).cancel(ID_ALERT)
                  EngineEvents.emit("quiet")
                  release()
                },
            )
            .also { it.start() }
  }

  /** The flash step with the app closed: a heads-up « Repos terminé » that lights the screen. */
  private fun headsUp(plan: EnginePlan) {
    val notification =
        NotificationCompat.Builder(this, CHANNEL_ALERT)
            .setSmallIcon(R.drawable.ic_stat_sport)
            .setContentTitle(plan.words.restOver)
            .setContentText(plan.title)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setSilent(true)
            .setAutoCancel(true)
            .setTimeoutAfter(((plan.alert.flashFor + plan.alert.vibrateFor + plan.alert.soundFor) * 1000L).coerceAtLeast(3_000L))
            .setContentIntent(open(this, plan.sessionId))
            .build()
    try {
      NotificationManagerCompat.from(this).notify(ID_ALERT, notification)
    } catch (_: SecurityException) {
      // Notifications refused: the vibration and the sound still say it.
    }
  }

  private fun quiet() {
    alert?.stop()
    alert = null
    NotificationManagerCompat.from(this).cancel(ID_ALERT)
  }

  private fun hold(ms: Long) {
    val power = getSystemService(PowerManager::class.java) ?: return
    if (wake?.isHeld == true) wake?.release()
    wake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sport:rest").apply { acquire(ms.coerceAtMost(15 * 60_000L)) }
  }

  private fun release() {
    if (wake?.isHeld == true) wake?.release()
    wake = null
  }

  private fun stopEverything() {
    // A plan handed from now on starts the service anew rather than reaching this one as it goes.
    if (live === this) live = null
    quiet()
    release()
    handler.removeCallbacks(restOver)
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    NotificationManagerCompat.from(this).cancel(ID_SESSION)
    stopSelf()
  }

  companion object {
    const val CHANNEL_SESSION = "sport.session"
    const val CHANNEL_ALERT = "sport.rest"
    private const val ID_SESSION = 7101
    private const val ID_ALERT = 7102
    const val ACTION_PLAN = "com.stephenprn.sport.engine.PLAN"
    const val ACTION_NUDGE = "com.stephenprn.sport.engine.NUDGE"
    const val ACTION_SKIP = "com.stephenprn.sport.engine.SKIP"
    const val ACTION_QUIET = "com.stephenprn.sport.engine.QUIET"

    /** The service running in this process, which a new plan reaches directly. */
    @Volatile private var live: SessionService? = null

    /**
     * The plan in the store, followed: handed straight to the service when it runs (no new start to
     * be refused while the app is in the background), else the service started (or nothing, when no
     * session runs).
     */
    fun follow(context: Context, action: String = ACTION_PLAN) {
      live?.let { service ->
        Handler(Looper.getMainLooper()).post { if (live === service) service.handle(action) else follow(context, action) }
        return
      }
      val intent = Intent(context, SessionService::class.java).setAction(action)
      val running = EngineStore(context).plan() != null
      if (!running && action == ACTION_PLAN) return
      try {
        if (running) ContextCompat.startForegroundService(context, intent) else context.startService(intent)
      } catch (_: Exception) {
        // Started from the background where Android refuses it: the app hands the plan again in front.
      }
    }

    fun channels(context: Context, words: EnginePlan.Words) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val manager = context.getSystemService(NotificationManager::class.java) ?: return
      manager.createNotificationChannel(
          NotificationChannel(CHANNEL_SESSION, words.channel, NotificationManager.IMPORTANCE_LOW).apply {
            setSound(null, null)
            enableVibration(false)
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
          },
      )
      manager.createNotificationChannel(
          NotificationChannel(CHANNEL_ALERT, words.alertChannel, NotificationManager.IMPORTANCE_HIGH).apply {
            // The engine plays its own sound and vibration, on the outputs the settings name.
            setSound(null, null)
            enableVibration(false)
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
          },
      )
    }

    fun open(context: Context, sessionId: String): PendingIntent =
        PendingIntent.getActivity(
            context,
            31,
            Intent(Intent.ACTION_VIEW, Uri.parse("${BuildConfig.APP_SCHEME}://session/${Uri.encode(sessionId)}"), context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    private fun action(context: Context, action: String): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            action.hashCode(),
            Intent(context, EngineReceiver::class.java).setAction(action),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
  }
}
