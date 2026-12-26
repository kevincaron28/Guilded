package top.kcaron.playgames

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The Guilded app's side of the module (modules/play-games/android/build.gradle): same names, nothing behind them.
object PlayGamesStart {
  fun run(@Suppress("UNUSED_PARAMETER") context: Context): Boolean = false
}

class PlayGamesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PlayGames")
    Function("available") { false }
    AsyncFunction("isAuthenticated") { false }
    AsyncFunction("signIn") { false }
    AsyncFunction("player") { null }
    Function("unlock") { _: String -> }
    Function("setSteps") { _: String, _: Double -> }
    Function("increment") { _: String, _: Double -> }
    Function("submitScore") { _: String, _: Double -> }
    AsyncFunction("showAchievements") { false }
    AsyncFunction("showLeaderboard") { _: String? -> false }
    AsyncFunction("recallSession") { null }
  }
}
