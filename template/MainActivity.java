package {package};

import android.app.Activity;
import android.os.Bundle;
import android.os.CountDownTimer;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final long SESSION = 25 * 60 * 1000L;
    private long remaining = SESSION;
    private CountDownTimer clock;
    private TextView timer;
    private Button start;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.activity_main);
        timer = (TextView) findViewById(R.id.timer);
        start = (Button) findViewById(R.id.start);

        start.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                if (clock == null) begin();
                else pause();
            }
        });
        findViewById(R.id.reset).setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { reset(); }
        });
    }

    private void display(long millis) {
        long seconds = (millis + 999) / 1000;
        timer.setText(String.format(Locale.US, "%02d:%02d",
                seconds / 60, seconds % 60));
    }

    private void begin() {
        start.setText("Pause");
        clock = new CountDownTimer(remaining, 250) {
            public void onTick(long millis) {
                remaining = millis;
                display(millis);
            }
            public void onFinish() { reset(); }
        }.start();
    }

    private void pause() {
        if (clock != null) clock.cancel();
        clock = null;
        start.setText("Resume");
    }

    private void reset() {
        pause();
        remaining = SESSION;
        display(remaining);
        start.setText(R.string.start);
    }

    protected void onDestroy() {
        if (clock != null) clock.cancel();
        super.onDestroy();
    }
}
