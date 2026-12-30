import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from server import Debugger


class DebugTest(unittest.TestCase):
    def test_forward_cleanup(self):
        with patch("devices._tool",return_value="adb"), patch("devices._call") as call:
            with patch("server.subprocess.Popen",side_effect=FileNotFoundError):
                debugger = Debugger()
                for owned in (False, True):
                    with self.assertRaises(FileNotFoundError):
                        debugger.attach(9999,"device",owned)
            call.assert_called_once_with("adb","-s","device","forward","--remove","tcp:9999")

    @unittest.skipUnless(shutil.which("jdb") and shutil.which("javac"),"requires JDK")
    def test_breakpoint(self):
        with tempfile.TemporaryDirectory() as folder:
            src = Path(folder)/"Probe.java"
            src.write_text("""class Probe {
  public static void main(String[] args) throws Exception {
    int n = 0;
    while (true) {
      Thread.sleep(100);
      n++;
    }
  }
}
""")
            subprocess.run(["javac","-g",src],check=True)
            debugger = Debugger()
            with subprocess.Popen(["java","-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=127.0.0.1:0",
                                   "-cp",folder,"Probe"],stdout=subprocess.PIPE) as vm:
                try:
                    port = int(vm.stdout.readline().split()[-1])
                    debugger.attach(port,"",False)

                    def expect(text):
                        deadline = time.monotonic()+6
                        while text not in debugger.message("")["log"]:
                            if time.monotonic() > deadline:
                                self.fail(debugger.log)
                            time.sleep(0.05)

                    expect("Initializing jdb")
                    with self.assertRaises(ValueError):
                        debugger.message("threads\nexit")
                    debugger.message("stop at Probe:6")
                    expect("Breakpoint hit")
                    debugger.message("locals")
                    expect("n = ")
                    debugger.message("next")
                    expect("Step completed")
                    debugger.message("cont")
                    debugger.message("exit")
                    self.assertFalse(debugger.message("")["active"])
                finally:
                    debugger.close()
                    vm.terminate()
