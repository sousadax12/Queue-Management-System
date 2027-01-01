package pro.joaosousa.queuedisplay.tv.ui.templates

import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.GraphicsMode
import pro.joaosousa.queuedisplay.tv.domain.model.QueuesZone
import pro.joaosousa.queuedisplay.tv.domain.model.TemplateId
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

/** A golden of each queue layout on the two TV sizes, with 1, 4 and 12 queues and one past a page (approved layouts plan). */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class QueueLayoutScreenshotTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun capture(template: TemplateId, counts: List<Int>, video: Boolean = false, suffix: String = "") {
        for (count in counts) {
            val queues = SampleQueues.take(count).let { if (video) it.withVideo() else it }
            // The second queue by name is the spotlight, to show it is chosen rather than first.
            val zone = QueuesZone(null, chime = true, featuredQueueId = queues.getOrNull(1)?.id)
            for ((size, qualifiers) in SIZES) {
                RuntimeEnvironment.setQualifiers(qualifiers)
                composeRule.setContent {
                    QueueDisplayTheme {
                        ScreenTemplates.forId(template).content(TemplateContent(queues, zone, 3, VideoPlaceholder), Modifier)
                    }
                }
                composeRule.onRoot().captureRoboImage("src/test/screenshots/${template.wire}_${count}_queues${suffix}_$size.png")
            }
        }
    }

    @Test
    fun grid() = capture(TemplateId.QUEUES_ONLY, listOf(1, 4, 12, 25))

    @Test
    fun board() = capture(TemplateId.QUEUES_BOARD, listOf(1, 4, 12, 25))

    // An odd count past six leaves the right column one row short; both columns start at the same top.
    @Test
    fun boardOddCount() = capture(TemplateId.QUEUES_BOARD, listOf(9))

    @Test
    fun featuredBeside() = capture(TemplateId.FEATURED_SIDE, listOf(1, 4, 12, 25))

    @Test
    fun featuredAbove() = capture(TemplateId.FEATURED_TOP, listOf(1, 4, 12, 25))

    @Test
    fun singleQueue() = capture(TemplateId.SINGLE_QUEUE, listOf(1, 4, 12))

    @Test
    fun queuesAndVideo() = capture(TemplateId.QUEUES_VIDEO, listOf(1, 4, 12), video = true)

    @Test
    fun spotlightAndVideo() = capture(TemplateId.FEATURED_VIDEO, listOf(1, 4, 12), video = true)

    @Test
    fun videoAndStrip() = capture(TemplateId.VIDEO_STRIP, listOf(1, 4, 12), video = true)

    // The spotlight queue has no link: its number fills the video area.
    @Test
    fun videoAreaWithoutLink() = capture(TemplateId.FEATURED_VIDEO, listOf(4), suffix = "_no_link")

    private companion object {
        val SIZES = listOf(
            "1920x1080" to "w960dp-h540dp-land-xhdpi",
            "1280x720" to "w1280dp-h720dp-land-mdpi",
        )
    }
}
