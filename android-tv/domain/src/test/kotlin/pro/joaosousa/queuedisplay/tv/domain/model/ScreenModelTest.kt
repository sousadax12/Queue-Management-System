package pro.joaosousa.queuedisplay.tv.domain.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class ScreenModelTest {

    private fun queue(id: String, name: String) = Queue(
        id = id, siteId = "s", name = name, number = 0, icon = QueueDefaults.ICON,
        backgroundColor = QueueDefaults.BACKGROUND_COLOR, foregroundColor = QueueDefaults.FOREGROUND_COLOR,
        videoUrl = "", videoVolume = 0.0, soundVolume = 1.0, velocity = 60.0,
    )

    private val queues = listOf(queue("q3", "Caixa"), queue("q1", "Balcão B"), queue("q2", "Balcão A"))

    @Test
    fun `null queueIds shows every queue of the site by name`() {
        val zone = QueuesZone(queueIds = null, chime = true)
        assertEquals(listOf("q2", "q1", "q3"), zone.select(queues).map { it.id })
    }

    @Test
    fun `listed queueIds keep their order and skip unknown ids`() {
        val zone = QueuesZone(queueIds = listOf("q3", "gone", "q2"), chime = true)
        assertEquals(listOf("q3", "q2"), zone.select(queues).map { it.id })
    }

    @Test
    fun `an empty list shows no queues, unlike null`() {
        assertEquals(emptyList<Queue>(), QueuesZone(queueIds = emptyList(), chime = true).select(queues))
    }

    @Test
    fun `device shows its own screen, else the site default`() {
        val site = Site(
            id = "s", name = "S", timeZone = "UTC", locale = "pt-PT", defaultScreenId = "def",
            ticker = TickerSettings(emptyList(), 60.0, 15), chime = ChimeSettings(true, 1.0), maintenanceHour = 4,
        )
        val own = Device("u", siteId = "s", screenId = "mine", name = null, identifyUntilEpochMillis = null)
        assertEquals("mine", own.effectiveScreenId(site))
        assertEquals("def", own.copy(screenId = null).effectiveScreenId(site))
        assertNull(own.copy(screenId = null).effectiveScreenId(null))
    }

    @Test
    fun `template wire values round trip and unknown values are null`() {
        TemplateId.entries.forEach { assertEquals(it, TemplateId.fromWire(it.wire)) }
        assertNull(TemplateId.fromWire("carousel"))
        assertEquals(TemplateId.QUEUES_ONLY, TemplateId.FALLBACK)
    }

    @Test
    fun `the spotlight is the featured queue, taken out of the others, which stay by name`() {
        val zone = zoneFeaturing("q3")
        val arranged = zone.arrange(queues)
        assertEquals("q3", arranged.spotlight!!.id)
        assertEquals(listOf("q2", "q1"), arranged.others.map { it.id })
    }

    @Test
    fun `without a featured queue, or when it is gone, the spotlight is the first queue by name`() {
        listOf(null, "deleted").forEach { featured ->
            val arranged = zoneFeaturing(featured).arrange(queues)
            assertEquals("q2", arranged.spotlight!!.id, "featured=$featured")
            assertEquals(listOf("q1", "q3"), arranged.others.map { it.id }, "featured=$featured")
        }
    }

    @Test
    fun `a video layout plays the spotlight queue's video`() {
        assertEquals("q3", zoneFeaturing("q3").videoQueue(queues)!!.id)
    }

    @Test
    fun `a video layout plays the first queue by name when the featured queue is unset or gone`() {
        listOf(null, "deleted").forEach { featured ->
            assertEquals("q2", zoneFeaturing(featured).videoQueue(queues)!!.id, "featured=$featured")
        }
    }

    @Test
    fun `a video layout has no video queue without queues`() {
        assertNull(QueuesZone.DEFAULT.videoQueue(emptyList()))
    }

    @Test
    fun `no queues means no spotlight`() {
        assertEquals(QueueArrangement(null, emptyList()), QueuesZone.DEFAULT.arrange(emptyList()))
    }

    @Test
    fun `a screen with no queues zone shows every queue by name`() {
        assertEquals(listOf("q2", "q1", "q3"), QueuesZone.DEFAULT.ordered(queues).map { it.id })
    }

    @Test
    fun `pages hold at most the page size, and there is always one`() {
        assertEquals(listOf(listOf(1, 2), listOf(3)), listOf(1, 2, 3).pages(2))
        assertEquals(listOf(emptyList<Int>()), emptyList<Int>().pages(24))
    }

    private fun zoneFeaturing(featured: String?) = QueuesZone(queueIds = null, chime = true, featuredQueueId = featured)
}
