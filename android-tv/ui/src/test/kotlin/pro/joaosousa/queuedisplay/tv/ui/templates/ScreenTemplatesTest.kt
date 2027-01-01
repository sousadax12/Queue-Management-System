package pro.joaosousa.queuedisplay.tv.ui.templates

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test
import pro.joaosousa.queuedisplay.tv.domain.model.TemplateId

/**
 * `android-tv/contract/templates.json` (C6) lists exactly the templates this app draws, so the portal
 * never offers a layout a box cannot show. The other half, that every listed id is a `TemplateId`
 * the contract knows, is `ContractDriftTest` in `:data`.
 */
class ScreenTemplatesTest {

    private val published: List<String> =
        Regex(""""id":\s*"([a-z_]+)"""").findAll(File("../contract/templates.json").readText()).map { it.groupValues[1] }.toList()

    @Test
    fun `templates json lists the registry's templates and nothing else`() {
        assertEquals(ScreenTemplates.drawn.map { it.id.wire }.sorted(), published.sorted())
    }

    @Test
    fun `the registry draws the five queue layouts and the three video layouts`() {
        assertEquals(
            listOf(
                "queues_only", "queues_board", "featured_side", "featured_top", "single_queue",
                "queues_video", "featured_video", "video_strip",
            ),
            ScreenTemplates.drawn.map { it.id.wire },
        )
    }

    @Test
    fun `a template the app does not draw falls back to queues_only`() {
        listOf(TemplateId.QUEUES_MEDIA, TemplateId.FULLSCREEN_MEDIA, TemplateId.MEDIA_TICKER_CLOCK).forEach {
            assertEquals(it.name, TemplateId.QUEUES_ONLY, ScreenTemplates.forId(it).id)
        }
        assertEquals(TemplateId.FEATURED_TOP, ScreenTemplates.forId(TemplateId.FEATURED_TOP).id)
    }

    @Test
    fun `the grid shape fits every page size with room to spare`() {
        (1..24).forEach { n ->
            val shape = gridShape(n)
            assert(shape.columns * shape.rows >= n) { "$n queues do not fit ${shape.columns}x${shape.rows}" }
            assert(shape.columns * shape.rows <= n + 3 || n <= 3) { "$n queues leave too many empty cells in ${shape.columns}x${shape.rows}" }
        }
    }
}
