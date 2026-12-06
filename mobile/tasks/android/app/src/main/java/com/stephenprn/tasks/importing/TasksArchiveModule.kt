package com.stephenprn.tasks.importing

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.util.zip.ZipInputStream

/**
 * Google Tasks' export as text, for the import (`src/app/importing.ts`): the file picked (copied into
 * the app's cache by the picker) is either `Tasks.json` itself, or Takeout's `.zip`, whose
 * `Tasks/Tasks.json` is read out of it. Only a file in the app's own storage is read, and only so much.
 * Tasks' own (a module of the old kind, through React Native's interop): no spec of the suite's needs it.
 */
class TasksArchiveModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = NAME

  @ReactMethod
  fun readExport(path: String, promise: Promise) {
    Thread {
      try {
        val file = File(path).canonicalFile
        val mine = listOf(reactContext.cacheDir, reactContext.filesDir).any { file.path.startsWith(it.canonicalPath + File.separator) }
        if (!mine || !file.isFile) {
          promise.reject("unreadable", "Not a file of the app")
          return@Thread
        }
        val head = ByteArray(2)
        val read = file.inputStream().use { it.read(head) }
        val zipped = read == 2 && head[0] == 'P'.code.toByte() && head[1] == 'K'.code.toByte()
        val text = if (zipped) fromZip(file) else readCapped(file.inputStream())
        if (text == null) promise.reject("missing", "No Tasks.json") else promise.resolve(text)
      } catch (error: Exception) {
        promise.reject("unreadable", error.message, error)
      }
    }.start()
  }

  private fun fromZip(file: File): String? {
    ZipInputStream(file.inputStream().buffered()).use { zip ->
      var entry = zip.nextEntry
      while (entry != null) {
        if (!entry.isDirectory && entry.name.substringAfterLast('/').equals("Tasks.json", ignoreCase = true)) return readCapped(zip)
        entry = zip.nextEntry
      }
    }
    return null
  }

  /** At most [MAX_BYTES]: a list of tasks is never that big; anything bigger is not one. */
  private fun readCapped(stream: java.io.InputStream): String? {
    val out = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(64 * 1024)
    while (true) {
      val count = stream.read(buffer)
      if (count < 0) break
      out.write(buffer, 0, count)
      if (out.size() > MAX_BYTES) return null
    }
    return out.toString(Charsets.UTF_8.name())
  }

  companion object {
    const val NAME = "TasksArchive"
    private const val MAX_BYTES = 50 * 1024 * 1024
  }
}
