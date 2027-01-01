package pro.joaosousa.queuedisplay.operator.firebase

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import dagger.hilt.android.testing.HiltAndroidRule
import dagger.hilt.android.testing.HiltAndroidTest
import dagger.hilt.android.testing.HiltTestApplication
import javax.inject.Inject
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * The box's pairing identity lives apart from the email login, so an email sign-in, a sign-out or a
 * sign-in racing the box's anonymous one can't replace its uid (and leave its device doc and code behind).
 */
@HiltAndroidTest
@RunWith(RobolectricTestRunner::class)
@Config(application = HiltTestApplication::class)
class BoxIdentityTest {

    @get:Rule
    val hiltRule = HiltAndroidRule(this)

    @Inject
    lateinit var loginAuth: FirebaseAuth

    @Inject
    lateinit var loginDb: FirebaseFirestore

    @Inject
    @field:BoxIdentity
    lateinit var boxAuth: FirebaseAuth

    @Inject
    @field:BoxIdentity
    lateinit var boxDb: FirebaseFirestore

    @Before
    fun inject() = hiltRule.inject()

    @Test
    fun `the box identity has a FirebaseApp of its own, with its own Auth and Firestore`() {
        assertNotEquals(loginAuth.app.name, boxAuth.app.name)
        assertSame(boxAuth.app, boxDb.app)
        assertSame(loginAuth.app, loginDb.app)
    }
}
