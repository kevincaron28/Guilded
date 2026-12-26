package top.kcaron.playgames

import android.app.Application
import android.content.Context
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

// Starts Play Games with the app itself (Application.onCreate, where Google asks for it), before the first screen, so the
// automatic sign-in does not wait for the JavaScript to load. The Guilded app's PlayGamesStart does nothing.
class PlayGamesPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> = listOf(
    object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) { PlayGamesStart.run(application) }
    }
  )
}
