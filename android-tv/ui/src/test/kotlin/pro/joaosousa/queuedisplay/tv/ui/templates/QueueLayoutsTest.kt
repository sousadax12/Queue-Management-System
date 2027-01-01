package pro.joaosousa.queuedisplay.tv.ui.templates

import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.text.TextLayoutResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.GraphicsMode
import pro.joaosousa.queuedisplay.tv.domain.model.Queue
import pro.joaosousa.queuedisplay.tv.domain.model.QueuesZone
import pro.joaosousa.queuedisplay.tv.domain.model.TemplateId
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme
import pro.joaosousa.queuedisplay.tv.ui.zones.ZoneTags

/** What each queue layout shows: every queue of the site on a default-screen TV, and the approved layouts plan. */
// Native graphics measure real glyphs; the default mode gives every text a 1 dp width.
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class QueueLayoutsTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun show(
        template: TemplateId,
        queues: List<Queue>,
        featured: String? = null,
        safeArea: Int = 0,
        ids: List<String>? = null,
        qualifiers: String = "w1280dp-h720dp-land-mdpi",
    ) {
        val content = TemplateContent(queues, QueuesZone(ids, chime = true, featuredQueueId = featured), safeArea)
        if (shown.value == null) {
            RuntimeEnvironment.setQualifiers(qualifiers)
            composeRule.setContent {
                QueueDisplayTheme { shown.value?.let { (t, c) -> ScreenTemplates.forId(t).content(c, Modifier) } }
            }
        }
        shown.value = template to content
    }

    // A test that shows several layouts swaps them in one composition: the rule sets content once.
    private val shown = mutableStateOf<Pair<TemplateId, TemplateContent>?>(null)

    private fun name(n: Int) = "Fila %02d".format(n)

    private fun onScreen(n: Int) = composeRule.onAllNodesWithText(name(n)).fetchSemanticsNodes().isNotEmpty()

    @Test
    fun `a default screen shows every queue of a 24-queue site`() {
        show(TemplateId.QUEUES_ONLY, SampleQueues.numbered(24))
        (1..24).forEach { composeRule.onNodeWithText(name(it)).assertIsDisplayed() }
    }

    @Test
    fun `past 24 queues the grid turns to the next page every 10 seconds, and round again`() {
        show(TemplateId.QUEUES_ONLY, SampleQueues.numbered(30))
        assertEquals((1..24).toList(), (1..30).filter(::onScreen))

        composeRule.mainClock.advanceTimeBy(9_000)
        assertEquals((1..24).toList(), (1..30).filter(::onScreen))
        composeRule.mainClock.advanceTimeBy(1_500)
        assertEquals((25..30).toList(), (1..30).filter(::onScreen))

        composeRule.mainClock.advanceTimeBy(10_000)
        assertEquals((1..24).toList(), (1..30).filter(::onScreen))
    }

    @Test
    fun `the board pages the same way`() {
        show(TemplateId.QUEUES_BOARD, SampleQueues.numbered(25))
        assertEquals((1..24).toList(), (1..25).filter(::onScreen))
        composeRule.mainClock.advanceTimeBy(10_500)
        assertEquals(listOf(25), (1..25).filter(::onScreen))
    }

    @Test
    fun `featured beside puts the chosen queue in the spotlight and 8 of the others beside it`() {
        show(TemplateId.FEATURED_SIDE, SampleQueues.numbered(12), featured = "n_06")

        composeRule.onNode(hasText(name(6)) and hasAnyAncestor(hasTestTag(ZoneTags.SPOTLIGHT))).assertIsDisplayed()
        composeRule.onAllNodesWithText(name(6)).assertCountEquals(1)
        assertEquals((1..12).filter { it != 6 }.take(8), (1..12).filter(::onScreen).filter { it != 6 })

        composeRule.mainClock.advanceTimeBy(10_500)
        assertEquals((1..12).filter { it != 6 }.drop(8), (1..12).filter(::onScreen).filter { it != 6 })
        composeRule.onNode(hasText(name(6)) and hasAnyAncestor(hasTestTag(ZoneTags.SPOTLIGHT))).assertIsDisplayed()
    }

    @Test
    fun `featured above shows 6 of the others along the bottom`() {
        show(TemplateId.FEATURED_TOP, SampleQueues.numbered(10), featured = "n_10")

        composeRule.onNode(hasText(name(10)) and hasAnyAncestor(hasTestTag(ZoneTags.SPOTLIGHT))).assertIsDisplayed()
        assertEquals((1..6).toList(), (1..9).filter(::onScreen))
        composeRule.mainClock.advanceTimeBy(10_500)
        assertEquals((7..9).toList(), (1..9).filter(::onScreen))
    }

    @Test
    fun `the spotlight is the first queue by name when none is chosen or the chosen one is gone`() {
        listOf(null, "deleted").forEach { featured ->
            show(TemplateId.FEATURED_SIDE, SampleQueues.numbered(3), featured = featured)
            composeRule.onNode(hasText(name(1)) and hasAnyAncestor(hasTestTag(ZoneTags.SPOTLIGHT))).assertIsDisplayed()
            composeRule.onAllNodesWithText(name(1)).assertCountEquals(1)
        }
    }

    @Test
    fun `a featured layout with no other queue gives the spotlight the whole screen`() {
        show(TemplateId.FEATURED_SIDE, SampleQueues.numbered(1))
        val bounds = composeRule.onNodeWithTag(ZoneTags.SPOTLIGHT).getUnclippedBoundsInRoot()
        assertEquals(1280.dp, bounds.width)
        assertEquals(720.dp, bounds.height)
    }

    @Test
    fun `featured beside gives the spotlight 64 percent of the width, and featured above 64 percent of the height`() {
        show(TemplateId.FEATURED_SIDE, SampleQueues.numbered(4))
        val side = composeRule.onNodeWithTag(ZoneTags.SPOTLIGHT).getUnclippedBoundsInRoot()
        assertEquals(720.dp, side.height)
        assertEquals((1280f - 720f / 135f) * 0.64f, side.width.value, 0.5f)
    }

    @Test
    fun `featured above gives the spotlight 64 percent of the height`() {
        show(TemplateId.FEATURED_TOP, SampleQueues.numbered(4))
        val top = composeRule.onNodeWithTag(ZoneTags.SPOTLIGHT).getUnclippedBoundsInRoot()
        assertEquals(1280.dp, top.width)
        assertEquals((720f - 720f / 135f) * 0.64f, top.height.value, 0.5f)
    }

    @Test
    fun `single queue shows only the spotlight`() {
        show(TemplateId.SINGLE_QUEUE, SampleQueues.numbered(5), featured = "n_03")
        composeRule.onNode(hasText(name(3)) and hasAnyAncestor(hasTestTag(ZoneTags.SPOTLIGHT))).assertIsDisplayed()
        assertEquals(listOf(3), (1..5).filter(::onScreen))
    }

    @Test
    fun `the safe area insets every edge by its percentage`() {
        show(TemplateId.SINGLE_QUEUE, SampleQueues.numbered(1), safeArea = 10)
        val bounds = composeRule.onNodeWithTag(ZoneTags.SPOTLIGHT).getUnclippedBoundsInRoot()
        assertEquals(128.dp, bounds.left)
        assertEquals(72.dp, bounds.top)
        assertEquals(1024.dp, bounds.width)
        assertEquals(576.dp, bounds.height)
    }

    @Test
    fun `a zone that lists queue ids shows only those`() {
        show(TemplateId.QUEUES_ONLY, SampleQueues.numbered(4), ids = listOf("n_04", "n_02"))
        assertEquals(listOf(2, 4), (1..4).filter(::onScreen))
    }

    @Test
    fun `every layout says so when the site has no queue`() {
        ScreenTemplates.drawn.forEach {
            show(it.id, emptyList())
            composeRule.onAllNodesWithTag(ZoneTags.NO_QUEUES).assertCountEquals(1)
        }
    }

    // "Atendimento geral" wraps to two lines in a 1080p TV's (960x540 dp) single queue, and cut the number in half.
    private val wrappingName = "Atendimento geral"
    private val tv1080p = "w960dp-h540dp-land-xhdpi"

    private fun layoutOf(node: SemanticsNodeInteraction): TextLayoutResult {
        val layouts = mutableListOf<TextLayoutResult>()
        node.fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action?.invoke(layouts)
        return layouts.single()
    }

    // A number squeezed by a full tile is laid out in a box shorter than its glyphs: it overflows.
    private fun assertNumberWhole(number: String, within: SemanticsNodeInteraction) {
        assertTrue("the number $number is cut", !layoutOf(within).hasVisualOverflow)
    }

    private fun assertNumberInsideSpotlight(number: Int) = assertNumberWhole(
        number.toString(),
        composeRule.onNode(hasText(number.toString()) and hasAnyAncestor(hasTestTag(ZoneTags.SPOTLIGHT))),
    )

    // A word too long for a small grid tile is broken over two lines at a syllable, not cut.
    @Test
    fun `a word too long for a small grid tile breaks over two lines with nothing cut`() {
        val long = SampleQueues.numbered(1).single().copy(name = "Anatomopatologicamente", number = 99)
        show(TemplateId.QUEUES_ONLY, listOf(long) + SampleQueues.numbered(29).map { it.copy(id = "x" + it.id) }, qualifiers = tv1080p)
        val layout = layoutOf(composeRule.onNodeWithText("Anatomopatologicamente"))
        assertEquals(2, layout.lineCount)
        assertTrue("the name is cut", !layout.hasVisualOverflow)
        assertNumberWhole("99", composeRule.onNodeWithText("99"))
        composeRule.onRoot().captureRoboImage("src/test/screenshots/queues_only_30_queues_long_word_1920x1080.png")
    }

    // Tiles composed for a 2-queue grid take the smaller size of a 30-queue grid.
    @Test
    fun `tiles already on screen resize their names and keep their numbers whole when the site grows from 2 to 30 queues`() {
        fun queues(count: Int) = SampleQueues.numbered(count).mapIndexed { i, q -> if (i < 2) q.copy(number = 99 - 22 * i) else q }
        show(TemplateId.QUEUES_ONLY, queues(2), qualifiers = tv1080p)
        composeRule.waitForIdle()
        show(TemplateId.QUEUES_ONLY, queues(30), qualifiers = tv1080p)
        fun nameSize(n: Int) = layoutOf(composeRule.onNodeWithText(name(n))).layoutInput.style.fontSize
        assertEquals(nameSize(3), nameSize(1))
        assertEquals(nameSize(3), nameSize(2))
        listOf("99", "77").forEach { assertNumberWhole(it, composeRule.onNodeWithText(it)) }
    }

    @Test
    fun `a name that wraps to two lines leaves the number whole inside the single queue`() {
        show(TemplateId.SINGLE_QUEUE, SampleQueues.numbered(1).map { it.copy(name = wrappingName, number = 12) }, qualifiers = tv1080p)
        assertNumberInsideSpotlight(12)
    }

    @Test
    fun `a wrapping name leaves the number whole in the featured spotlights and the grid`() {
        val queues = SampleQueues.numbered(4).mapIndexed { i, q -> if (i == 0) q.copy(name = wrappingName, number = 12) else q }
        listOf(TemplateId.FEATURED_TOP, TemplateId.FEATURED_SIDE).forEach {
            show(it, queues, featured = "n_01", qualifiers = tv1080p)
            assertNumberInsideSpotlight(12)
        }
        show(TemplateId.QUEUES_ONLY, queues, qualifiers = tv1080p)
        assertNumberWhole("12", composeRule.onNodeWithText("12"))
    }

    @Test
    fun `board columns start at the same top with an odd count, and names start in one line`() {
        val icons = listOf(0xf007, 0xf0f8, 0xf0f1)
        show(TemplateId.QUEUES_BOARD, SampleQueues.numbered(9).mapIndexed { i, q -> q.copy(icon = icons[i % 3]) })
        fun bounds(n: Int) = composeRule.onNodeWithText(name(n)).getUnclippedBoundsInRoot()
        assertEquals(bounds(1).top, bounds(6).top)
        assertEquals(bounds(1).left, bounds(2).left)
        assertEquals(bounds(1).left, bounds(3).left)
    }

    @Test
    fun `a long name on a board row shrinks and wraps whole instead of ending in an ellipsis`() {
        show(TemplateId.FEATURED_SIDE, SampleQueues.numbered(3).mapIndexed { i, q -> if (i == 2) q.copy(name = "Urgência e cuidados continuados") else q })
        assertTrue("the name is cut", !layoutOf(composeRule.onNodeWithText("Urgência e cuidados continuados")).hasVisualOverflow)
    }
}
