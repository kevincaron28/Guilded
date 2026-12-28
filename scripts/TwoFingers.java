import android.os.SystemClock;
import android.view.InputEvent;
import android.view.MotionEvent;
import java.lang.reflect.Method;

/** Temporary (never merged): two real fingers on a test phone's screen, through Android's own input. */
public class TwoFingers {
  static Object im; static Method inject; static long down;
  static float[][] at = new float[2][]; // finger id -> x, y (null: lifted)

  static void send(int action, int changed) throws Exception {
    int n = 0; for (float[] p : at) if (p != null) n++;
    MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[n];
    MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[n];
    int i = 0, index = 0;
    for (int id = 0; id < 2; id++) if (at[id] != null) {
      props[i] = new MotionEvent.PointerProperties(); props[i].id = id; props[i].toolType = MotionEvent.TOOL_TYPE_FINGER;
      coords[i] = new MotionEvent.PointerCoords(); coords[i].x = at[id][0]; coords[i].y = at[id][1]; coords[i].pressure = 1; coords[i].size = 1;
      if (id == changed) index = i;
      i++;
    }
    if (action == MotionEvent.ACTION_DOWN && n > 1) action = MotionEvent.ACTION_POINTER_DOWN | (index << MotionEvent.ACTION_POINTER_INDEX_SHIFT);
    if (action == MotionEvent.ACTION_UP && n > 1) action = MotionEvent.ACTION_POINTER_UP | (index << MotionEvent.ACTION_POINTER_INDEX_SHIFT);
    MotionEvent e = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, n, props, coords, 0, 0, 1, 1, 0, 0, 0x1002, 0);
    inject.invoke(im, e, 0); e.recycle();
  }
  static void press(int id, float x, float y) throws Exception { if (at[0] == null && at[1] == null) down = SystemClock.uptimeMillis(); at[id] = new float[] { x, y }; send(MotionEvent.ACTION_DOWN, id); }
  static void move(int id, float x, float y) throws Exception { at[id] = new float[] { x, y }; send(MotionEvent.ACTION_MOVE, id); }
  static void lift(int id) throws Exception { send(MotionEvent.ACTION_UP, id); at[id] = null; }
  static void wait(int ms) { SystemClock.sleep(ms); }
  static void shot(String name) { System.out.println("SHOT " + name); System.out.flush(); wait(1500); }

  public static void main(String[] a) throws Exception {
    Class<?> c = Class.forName("android.hardware.input.InputManagerGlobal");
    im = c.getMethod("getInstance").invoke(null); inject = c.getMethod("injectInputEvent", InputEvent.class, int.class);
    float px = 922, py = 1640;
    press(0, 300, 1300);
    for (int round = 1; round <= 5; round++) {
      for (int k = 0; k < 100; k++) { double t = k * Math.PI / 25; move(0, 300 + (float) (120 * Math.cos(t)), 1300 + (float) (120 * Math.sin(t))); wait(30); }
      move(0, 420, 1300); wait(200);
      if (round == 1) shot("1-thumb-alone");
      press(1, px, py); wait(90); lift(1); wait(150);
      if (round == 1 || round == 5) shot("2-after-pull-" + round);
      press(1, px, py); wait(90); lift(1); wait(150);
      if (round == 5) shot("3-after-a-second-pull");
    }
    lift(0); wait(300); shot("4-thumb-lifted");
    press(1, px, py); wait(150); press(0, 300, 1300); wait(40);
    for (int k = 1; k <= 8; k++) { move(0, 300 + 15 * k, 1300); wait(20); }
    lift(1); wait(200); shot("5-pull-first-then-thumb");
    lift(0); wait(300);
    System.out.println("DONE"); System.exit(0);
  }
}
