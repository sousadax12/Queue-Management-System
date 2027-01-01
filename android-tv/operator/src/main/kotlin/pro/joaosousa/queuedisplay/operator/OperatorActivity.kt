package pro.joaosousa.queuedisplay.operator

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.runtime.Composable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dagger.hilt.android.AndroidEntryPoint
import pro.joaosousa.queuedisplay.operator.queues.QueuesViewModel
import pro.joaosousa.queuedisplay.operator.ticker.TickerViewModel
import pro.joaosousa.queuedisplay.operator.ui.OperatorApp
import pro.joaosousa.queuedisplay.operator.ui.OperatorTheme
import pro.joaosousa.queuedisplay.operator.ui.QueueActions
import pro.joaosousa.queuedisplay.operator.ui.UpdateScreen
import pro.joaosousa.queuedisplay.operator.update.UpdateViewModel
import pro.joaosousa.queuedisplay.tv.domain.operator.QueueNumber
import pro.joaosousa.queuedisplay.update.UpdateState

/**
 * The single activity: login → setup → home, driven by the session and the selected queue. While
 * the self-updater downloads and installs a new release, its screen replaces them.
 */
@AndroidEntryPoint
class OperatorActivity : ComponentActivity() {

    private val viewModel: OperatorViewModel by viewModels()
    private val queuesViewModel: QueuesViewModel by viewModels()
    private val tickerViewModel: TickerViewModel by viewModels()
    private val updateViewModel: UpdateViewModel by viewModels()

    private val queueActions = object : QueueActions {
        override fun select(queueId: String) = queuesViewModel.select(queueId)
        override fun advance(direction: QueueNumber.Direction) = queuesViewModel.advance(direction)
        override fun backToSetup() = queuesViewModel.backToSetup()
        override fun retry() = queuesViewModel.retry()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // A counter screen nobody touches for hours: without this the box starts its screensaver
        // and then sleeps, which looks like the app closing by itself.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContent {
            OperatorTheme {
                val update = updateViewModel.state.collectAsStateWithLifecycle().value
                if (update == UpdateState.Idle) App() else UpdateScreen(update)
            }
        }
    }

    @Composable
    private fun App() {
        OperatorApp(
            state = viewModel.state.collectAsStateWithLifecycle().value,
            queues = queuesViewModel.ui.collectAsStateWithLifecycle().value,
            headlines = tickerViewModel.headlines.collectAsStateWithLifecycle().value,
            queueActions = queueActions,
            onSignIn = viewModel::signIn,
            onSignOut = viewModel::signOut,
            onAcknowledge = viewModel::acknowledge,
            onRetry = viewModel::start,
            pairing = viewModel.pairing.collectAsStateWithLifecycle().value,
            portalUrl = BuildConfig.PORTAL_URL,
            onRenewPairing = viewModel::renewPairing,
            accountNotice = viewModel.accountNotice.collectAsStateWithLifecycle().value,
        )
    }

    /** Each time the app comes to the front: at launch, and when the box or the TV wakes up. */
    override fun onStart() {
        super.onStart()
        updateViewModel.checkIfDue()
    }
}
