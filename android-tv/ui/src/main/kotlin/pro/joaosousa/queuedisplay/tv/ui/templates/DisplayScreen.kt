package pro.joaosousa.queuedisplay.tv.ui.templates

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import pro.joaosousa.queuedisplay.tv.domain.BuildInfo
import pro.joaosousa.queuedisplay.tv.domain.display.DisplayState
import pro.joaosousa.queuedisplay.tv.domain.model.TemplateId
import pro.joaosousa.queuedisplay.tv.ui.debug.DebugDisplayScreen

/** What the box shows: the screen's template once claimed, the status screen before that. */
@Composable
fun DisplayScreen(
    state: DisplayState,
    appName: String,
    buildInfo: BuildInfo,
    modifier: Modifier = Modifier,
) {
    if (state is DisplayState.Claimed) {
        val template = ScreenTemplates.forId(state.screen?.template ?: TemplateId.FALLBACK)
        template.content(TemplateContent.of(state.screen, state.queues), modifier)
    } else {
        DebugDisplayScreen(state, appName, buildInfo, modifier)
    }
}
