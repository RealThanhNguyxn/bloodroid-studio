from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from android_index import analyze_project


class AndroidIndexTest(unittest.TestCase):
    def setUp(self):
        project = TemporaryDirectory()
        self.addCleanup(project.cleanup)
        self.root = Path(project.name)

    def write(self, relative, text):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def test_resource_navigation(self):
        layout = "app/src/main/res/layout-land/home.xml"
        self.write(layout, '<Button\n    android:id="@+id/go"/>')
        self.write("app/src/main/res/drawable-xhdpi/icon.9.png", "image")
        self.write("app/build/res/layout/generated.xml", "<View/>")
        result = analyze_project(self.root)
        self.assertEqual(result["diagnostics"], [])
        self.assertEqual([s["name"] for s in result["symbols"]],
                         ["@drawable/icon", "@layout/home", "@id/go"])
        self.assertEqual(result["symbols"][-1], dict(
            path=layout, line=2, column=22, kind="id", name="@id/go"))

    def test_named_values(self):
        self.write("res/values-fr/copy.xml", """<resources>
<!-- <string name="ignored"/> -->
<string name="hello">😀</string><color name='sky'>#000</color>
<item name="header" type="id"/>
<string-array name="cities"><item>London</item></string-array>
<style name="Theme.Test"><item name="custom">42</item></style>
</resources>""")
        result = analyze_project(self.root)
        self.assertEqual([s["name"] for s in result["symbols"]],
                         ["@string/hello", "@color/sky", "@id/header", "@array/cities", "@style/Theme.Test"])
        self.assertEqual(result["symbols"][1]["column"], 46)

    def test_forward_references(self):
        self.write("Activity.java", """class Activity {
    int x = R.layout.home, y = R.id.go;
    int z = R.id.gone;
    String ignored = "R.string.fake"; // R.color.fake
    int ok = android.R.id.content;
}""")
        self.write("Screen.kt", '''/* R.layout.fake */
val theme = R.style.Theme_App
val label = R . string . label
val msg = """R.id.fake"""
val oops = R.string.missing''')
        self.write("AndroidManifest.xml", '<application label="@string/label"/>')
        self.write("res/values/a.xml", """<resources>
<string name="label">hello</string>
<style name="Theme.App"/>
<color name="alias">@color/missing</color>
</resources>""")
        self.write("res/layout/home.xml", """<View id="@+id/go" label="@string/label"
    color="@android:color/black" text="@drawable/missing">
    <!-- @id/fake --><![CDATA[@string/fake]]>
</View>""")
        problems = analyze_project(self.root)["diagnostics"]
        self.assertEqual([(d["path"], d["line"], d["message"]) for d in problems], [
            ("Activity.java", 3, "Unresolved resource @id/gone"),
            ("Screen.kt", 5, "Unresolved resource @string/missing"),
            ("res/layout/home.xml", 2, "Unresolved resource @drawable/missing"),
            ("res/values/a.xml", 4, "Unresolved resource @color/missing"),
        ])
        self.assertEqual(problems[0]["column"], 13)

    def test_duplicates_are_scoped_to_configuration(self):
        for folder in ("values", "values-fr", "values-night"):
            self.write(f"res/{folder}/a.xml", '<resources><string name="app"/></resources>')
        self.write("res/values/b.xml", '<resources><string name="app"/></resources>')
        for layout in ("one", "two"):
            self.write(f"res/layout/{layout}.xml", '<View id="@+id/header"/>')
        self.assertEqual(analyze_project(self.root)["diagnostics"], [
            dict(path="res/values/b.xml", line=1, column=26,
                 message="Duplicate resource @string/app")])
