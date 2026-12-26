package top.kcaron.playgames

import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import com.google.android.gms.games.PlayGames
import com.google.android.gms.games.PlayGamesSdk
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Google Play Games Services v2 for Trash Pull (docs/plans/TRASH_PULL_PLAY_GAMES.md). Sign-in is automatic in v2: the game
// asks whether the player is signed in, and offers a button only when they are not. Achievements and scores are sent
// fire-and-forget (the SDK queues them while offline). Nothing here throws into JavaScript: a missing project id, a missing
// activity or a refusal reads as "not available" / false / null.
object PlayGamesStart {
  private var ready = false

  private fun hasProjectId(context: Context): Boolean = try {
    val info = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    info.metaData?.get("com.google.android.gms.games.APP_ID")?.toString()?.trim()?.isNotEmpty() == true
  } catch (e: Exception) {
    false
  }

  /** Google asks for this in Application.onCreate (PlayGamesPackage): it is what signs the player in by itself at launch. */
  @Synchronized
  fun run(context: Context): Boolean {
    if (ready) return true
    if (!hasProjectId(context)) return false
    return try {
      PlayGamesSdk.initialize(context)
      ready = true
      true
    } catch (e: Exception) {
      Log.w("PlayGames", "Play Games could not start", e)
      false
    }
  }
}

class PlayGamesModule : Module() {
  private fun start(): Boolean = appContext.reactContext?.applicationContext?.let { PlayGamesStart.run(it) } ?: false

  override fun definition() = ModuleDefinition {
    Name("PlayGames")

    OnCreate { start() }

    Function("available") { start() }

    AsyncFunction("isAuthenticated") { promise: Promise ->
      val activity = appContext.currentActivity
      if (!start() || activity == null) return@AsyncFunction promise.resolve(false)
      PlayGames.getGamesSignInClient(activity).isAuthenticated
        .addOnCompleteListener { task -> promise.resolve(task.isSuccessful && task.result?.isAuthenticated == true) }
    }

    AsyncFunction("signIn") { promise: Promise ->
      val activity = appContext.currentActivity
      if (!start() || activity == null) return@AsyncFunction promise.resolve(false)
      PlayGames.getGamesSignInClient(activity).signIn()
        .addOnCompleteListener { task -> promise.resolve(task.isSuccessful && task.result?.isAuthenticated == true) }
    }

    AsyncFunction("player") { promise: Promise ->
      val activity = appContext.currentActivity
      if (!start() || activity == null) return@AsyncFunction promise.resolve(null)
      PlayGames.getPlayersClient(activity).currentPlayer.addOnCompleteListener { task ->
        val p = if (task.isSuccessful) task.result else null
        promise.resolve(if (p == null) null else mapOf("id" to p.playerId, "name" to p.displayName))
      }
    }

    Function("unlock") { id: String ->
      val activity = appContext.currentActivity
      if (start() && activity != null) PlayGames.getAchievementsClient(activity).unlock(id)
    }

    Function("setSteps") { id: String, steps: Double ->
      val activity = appContext.currentActivity
      if (start() && activity != null && steps >= 1) PlayGames.getAchievementsClient(activity).setSteps(id, steps.toInt())
    }

    Function("increment") { id: String, steps: Double ->
      val activity = appContext.currentActivity
      if (start() && activity != null && steps >= 1) PlayGames.getAchievementsClient(activity).increment(id, steps.toInt())
    }

    Function("submitScore") { id: String, score: Double ->
      val activity = appContext.currentActivity
      if (start() && activity != null && score >= 0) PlayGames.getLeaderboardsClient(activity).submitScore(id, score.toLong())
    }

    AsyncFunction("showAchievements") { promise: Promise ->
      val activity = appContext.currentActivity
      if (!start() || activity == null) return@AsyncFunction promise.resolve(false)
      PlayGames.getAchievementsClient(activity).achievementsIntent.addOnCompleteListener { task ->
        val intent = if (task.isSuccessful) task.result else null
        if (intent == null) return@addOnCompleteListener promise.resolve(false)
        activity.startActivityForResult(intent, SHOW_UI)
        promise.resolve(true)
      }
    }

    AsyncFunction("showLeaderboard") { id: String?, promise: Promise ->
      val activity = appContext.currentActivity
      if (!start() || activity == null) return@AsyncFunction promise.resolve(false)
      val client = PlayGames.getLeaderboardsClient(activity)
      val ask = if (id.isNullOrEmpty()) client.allLeaderboardsIntent else client.getLeaderboardIntent(id)
      ask.addOnCompleteListener { task ->
        val intent = if (task.isSuccessful) task.result else null
        if (intent == null) return@addOnCompleteListener promise.resolve(false)
        activity.startActivityForResult(intent, SHOW_UI)
        promise.resolve(true)
      }
    }

    // Recall (developer.android.com/games/pgs/recall): a one-time session id the bot trades for this player's stored
    // Trash Pull account, so a new phone gets its account back with no recovery code.
    AsyncFunction("recallSession") { promise: Promise ->
      val activity = appContext.currentActivity
      if (!start() || activity == null) return@AsyncFunction promise.resolve(null)
      PlayGames.getRecallClient(activity).requestRecallAccess().addOnCompleteListener { task ->
        promise.resolve(if (task.isSuccessful) task.result?.sessionId else null)
      }
    }
  }

  companion object {
    private const val SHOW_UI = 9104
  }
}
