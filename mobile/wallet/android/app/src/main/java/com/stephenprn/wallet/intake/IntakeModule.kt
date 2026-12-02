package com.stephenprn.wallet.intake

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.view.WindowManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap
import com.stephenprn.unlease.specs.NativeIntakeSpec
import java.io.File
import java.lang.ref.WeakReference
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

/** As JavaScript receives it: the files copied into the app's cache (the grant lapses), and what they are. */
data class Share(val id: String, val subject: String, val files: List<String>, val mimeType: String)

/**
 * Wallet's side of the Intake spec (`mobile/shared/specs/NativeIntake.ts`): what another app hands it
 * to keep, opened with it or shared to it (a mail's attachment, a download, a file manager's « Ouvrir
 * avec »): an Apple Wallet pass (`.pkpass`), a ticket's PDF, pictures of a card. Each file is copied
 * into the cache and parked in [pending] until JavaScript takes it, and also emitted as `onShare`
 * while the module is alive (JavaScript dedupes by id). Nothing is kept before the person saves the
 * form it fills (`app/intake.ts`); the copies are removed once read or sealed.
 */
class IntakeModule(private val reactContext: ReactApplicationContext) : NativeIntakeSpec(reactContext) {

  init {
    live = WeakReference(this)
  }

  override fun invalidate() {
    if (live?.get() === this) live = null
    super.invalidate()
  }

  override fun takePendingShare(promise: Promise) {
    promise.resolve(toMap(pending.getAndSet(null)))
  }

  override fun setKeepScreenOn(on: Boolean) {
    UiThreadUtil.runOnUiThread {
      val window = reactContext.currentActivity?.window ?: return@runOnUiThread
      if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }

  private fun deliver(share: Share) {
    emitOnShare(toMap(share))
  }

  companion object {
    const val PASS = "application/vnd.apple.pkpass"
    /** A pass, a ticket or a picture larger than this is none a phone shares. */
    private const val MAX_BYTES = 40L * 1024 * 1024
    /** A card's front and back, a few tickets: more is not one item. */
    private const val MAX_FILES = 10

    private val pending = AtomicReference<Share?>(null)
    @Volatile private var live: WeakReference<IntakeModule>? = null
    private val io = Executors.newSingleThreadExecutor { runnable -> Thread(runnable, "intake-io").apply { isDaemon = true } }

    fun receive(context: Context, intent: Intent?) {
      if (intent == null) return
      val uris: List<Uri> =
          when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(streamExtra(intent))
            Intent.ACTION_SEND_MULTIPLE -> streamListExtra(intent)
            Intent.ACTION_VIEW -> listOfNotNull(intent.data?.takeIf { it.scheme == "content" || it.scheme == "file" })
            else -> return
          }.take(MAX_FILES)
      if (uris.isEmpty()) return
      val declared = (intent.type ?: "").lowercase()
      val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT) ?: ""
      val appContext = context.applicationContext
      io.execute {
        val dir = File(appContext.cacheDir, "shared-in").apply { mkdirs() }
        val files = mutableListOf<String>()
        var kind = ""
        for (uri in uris) {
          val name = nameOf(appContext, uri).lowercase()
          val type = (appContext.contentResolver.getType(uri) ?: declared).lowercase()
          // A file manager or a mail app often says only octet-stream or zip for a `.pkpass`: its name tells.
          val what =
              when {
                type == PASS || type == "application/vnd.apple.pkpasses" || name.endsWith(".pkpass") -> PASS
                type == "application/pdf" || name.endsWith(".pdf") -> "application/pdf"
                type.startsWith("image/") -> type
                else -> continue
              }
          if (kind.isEmpty()) kind = what
          // One kind of thing per share: a pass alone, or pictures and PDFs of one item.
          if ((kind == PASS) != (what == PASS)) continue
          try {
            val extension = when {
              what == PASS -> "pkpass"
              what == "application/pdf" -> "pdf"
              else -> what.substringAfter('/').substringBefore('+').ifEmpty { "jpg" }
            }
            val target = File(dir, "${UUID.randomUUID()}.$extension")
            appContext.contentResolver.openInputStream(uri)?.use { input -> target.outputStream().use { out -> copyBounded(input, out) } }
            if (target.length() > 0) files += target.absolutePath else target.delete()
          } catch (_: Exception) {
            // An unreadable file is skipped; the others still come.
          }
          if (kind == PASS) break
        }
        if (files.isEmpty()) return@execute
        park(Share(UUID.randomUUID().toString(), subject, files, kind))
      }
    }

    private fun nameOf(context: Context, uri: Uri): String {
      if (uri.scheme == "file") return uri.lastPathSegment ?: ""
      return try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
          if (cursor.moveToFirst()) cursor.getString(0) ?: "" else ""
        } ?: (uri.lastPathSegment ?: "")
      } catch (_: Exception) {
        uri.lastPathSegment ?: ""
      }
    }

    /** Kept until JavaScript takes it (after the first run, if the app is not set up yet), and sent at once to a live module. */
    private fun park(share: Share) {
      pending.set(share)
      live?.get()?.deliver(share)
    }

    private fun copyBounded(input: java.io.InputStream, out: java.io.OutputStream) {
      val buffer = ByteArray(64 * 1024)
      var total = 0L
      while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        total += read
        if (total > MAX_BYTES) throw IllegalStateException("file too large")
        out.write(buffer, 0, read)
      }
    }

    @Suppress("DEPRECATION")
    private fun streamExtra(intent: Intent): Uri? =
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableExtra(Intent.EXTRA_STREAM)

    @Suppress("DEPRECATION")
    private fun streamListExtra(intent: Intent): List<Uri> =
        (if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)) ?: emptyList()

    private fun toMap(share: Share?): WritableMap =
        Arguments.createMap().apply {
          putString("id", share?.id ?: "")
          putString("text", "")
          putString("subject", share?.subject ?: "")
          putString("mimeType", share?.mimeType ?: "")
          putArray("files", Arguments.createArray().apply { share?.files?.forEach { pushString(it) } })
        }
  }
}
