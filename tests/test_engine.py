import unittest
from engine import analyze, native, search


class EngineTests(unittest.TestCase):
    def test_offsets_and_symbols(self):
        info = analyze("Main.kt", '/* 🌻 */ fun roll() { println("}") }')
        self.assertEqual(info["tokens"][1], dict(kind="keyword", start=9, end=12))
        self.assertEqual(info["symbols"][0]["name"], "roll")
        self.assertEqual(info["diagnostics"], [])

    def test_unfinished(self):
        errors = analyze("A.java", 'class A {\n String x = "unfinished\n')["diagnostics"]
        self.assertEqual([e["line"] for e in errors], [2, 1])
        self.assertEqual(analyze("A.java", "// ]\n /* ( */")["diagnostics"], [])

    def test_xml(self):
        self.assertTrue(analyze("x.xml", '<?xml version="1.0" encoding="missing"?><x/>')["diagnostics"])
        self.assertTrue(analyze("x.xml", "<View></Other>")["diagnostics"])
        self.assertFalse(analyze("x.xml", '<View text="hello"/>')["diagnostics"])

    def test_search(self):
        docs = [("a", "🟢 bAbA\nbody"), ("b", "BaBa"), ("c", "AB")]
        hits = search("BABA", docs)
        self.assertEqual([(h["path"], h["column"]) for h in hits], [("a", 4), ("b", 1)])
        self.assertFalse(search("yB", docs))
        self.assertEqual(len(search("a", [("a", "a"*10000)])), 200)

    def test_plan(self):
        self.assertIn("MainActivity.java app/src/main/java/{packagePath}/MainActivity.java", native(b"Pcom.example.clock"))
        self.assertIn("MainActivity.kt app/src/main/java/{packagePath}/MainActivity.kt", native(b"Kcom.example.clock"))
        self.assertNotIn("MainActivity.java", " ".join(native(b"Kcom.example.clock")))
        self.assertEqual(native(b"WD"), ["build", "debug"])
