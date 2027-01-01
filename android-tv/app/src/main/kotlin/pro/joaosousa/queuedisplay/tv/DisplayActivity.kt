package pro.joaosousa.queuedisplay.tv

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import kotlinx.coroutines.launch
import pro.joaosousa.queuedisplay.tv.display.DisplayViewModel
import pro.joaosousa.queuedisplay.tv.display.PairingViewModel
import pro.joaosousa.queuedisplay.tv.domain.BuildInfo
import pro.joaosousa.queuedisplay.tv.domain.display.DisplayState
import pro.joaosousa.queuedisplay.tv.ui.debug.DebugDisplayScreen
import pro.joaosousa.queuedisplay.tv.ui.pairing.AccountBanner
import pro.joaosousa.queuedisplay.tv.ui.pairing.PairingScreen
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme
import pro.joaosousa.queuedisplay.tv.update.DisplayUpdates

/** The single activity: renders the screen full-screen, keeps the display awake and the app up to date. */
@AndroidEntryPoint
class DisplayActivity : ComponentActivity() {

    @Inject
    lateinit var buildInfo: BuildInfo

    @Inject
    lateinit var updates: DisplayUpdates

    private val viewModel: DisplayViewModel by viewModels()
    private val pairingViewModel: PairingViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        setContent {
            val state by viewModel.state.collectAsStateWithLifecycle()
            val accountNotice by viewModel.accountNotice.collectAsStateWithLifecycle()
            QueueDisplayTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    if (state is DisplayState.Unclaimed) {
                        // Only here is the pairing running: it starts with this screen and ends with it.
                        val pairing by pairingViewModel.state.collectAsStateWithLifecycle()
                        PairingScreen(pairing, BuildConfig.PORTAL_URL, onRenew = pairingViewModel::renew)
                    } else {
                        // M2: the read-path debug screen. Templates take over in M3.
                        DebugDisplayScreen(state = state, appName = getString(R.string.app_name), buildInfo = buildInfo)
                    }
                    AccountBanner(accountNotice)
                }
            }
        }

        // Only while the display is on screen: an update never pulls the app to the front of a box
        // someone has taken to its settings.
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { updates.keepUpToDate() }
        }
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
}
