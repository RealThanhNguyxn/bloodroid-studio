package {package}

import android.app.Activity
import android.os.Bundle
import android.os.CountDownTimer
import android.view.View
import android.widget.Button
import android.widget.TextView
import java.util.Locale

class MainActivity : Activity() {
    private val session = 25 * 60 * 1000L
    private var remaining = session
    private var clock: CountDownTimer? = null
    private lateinit var timer: TextView
    private lateinit var start: Button

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(R.layout.activity_main)
        timer = view(R.id.timer) as TextView
        start = view(R.id.start) as Button
        start.setOnClickListener { if (clock == null) begin() else pause() }
        view(R.id.reset).setOnClickListener { reset() }
    }

    private fun view(id: Int): View {
        val found: View? = findViewById(id)
        return checkNotNull(found)
    }

    private fun display(millis: Long) {
        val seconds = (millis + 999) / 1000
        timer.text = String.format(Locale.US, "%02d:%02d", seconds / 60, seconds % 60)
    }

    private fun begin() {
        start.text = "Pause"
        clock = object : CountDownTimer(remaining, 250) {
            override fun onTick(millis: Long) {
                remaining = millis
                display(millis)
            }

            override fun onFinish() = reset()
        }.start()
    }

    private fun pause() {
        clock?.cancel()
        clock = null
        start.text = "Resume"
    }

    private fun reset() {
        pause()
        remaining = session
        display(remaining)
        start.setText(R.string.start)
    }

    override fun onDestroy() {
        clock?.cancel()
        super.onDestroy()
    }
}
