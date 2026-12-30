from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import android_index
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

    def test_edits_reuse_unchanged_sources_and_relink_deletions(self):
        self.write("A.java", "int v = R.string.title;")
        value = self.write("res/values/a.xml", '<resources><string name="title">T</string></resources>')
        self.assertFalse(analyze_project(self.root)["diagnostics"])
        with patch.object(android_index, "_native", wraps=android_index._native) as native:
            analyze_project(self.root)["symbols"].clear()
            self.assertEqual(len(analyze_project(self.root)["symbols"]), 1)
            native.assert_not_called()
            value.write_text(value.read_text().replace(">T<", ">Title<"))
            analyze_project(self.root)
            self.assertEqual(native.call_count, 1)
            self.assertNotIn(b"A.java", native.call_args.args[0])
            native.reset_mock()
            value.unlink()
            self.assertEqual(analyze_project(self.root)["diagnostics"][0]["path"], "A.java")
            self.assertEqual(native.call_count, 1)
            self.assertTrue(native.call_args.args[0].startswith(b"L"))
            value.write_text('<resources><string name="title"/></resources>')
            self.assertFalse(analyze_project(self.root)["diagnostics"])

    def test_invalid_sources_and_project_switch(self):
        self.write("Broken.java", "").write_bytes(b"//\xff")
        self.write("Broken.kt", "R.id.fake\0")
        self.write("Big.java", "x" * (512 * 1024 + 1))
        self.write("res/raw/test.xml", "").write_bytes(b"\0\xff")
        good = self.write("res/layout/page.xml", "<View/>")
        (self.root / "link.xml").symlink_to(good)
        result = analyze_project(self.root)
        self.assertEqual([e["path"] for e in result["diagnostics"]],
                         ["Big.java", "Broken.java", "Broken.kt"])
        self.assertEqual([s["name"] for s in result["symbols"]], ["@layout/page", "@raw/test"])
        with TemporaryDirectory() as other:
            self.assertEqual(analyze_project(Path(other)), {"symbols": [], "diagnostics": []})
        self.assertEqual(analyze_project(self.root), result)

    def test_malformed_resources_keep_valid_neighbors(self):
        self.write("res/values/names.xml", """<resources>
    <string>missing</string>
    <color name="bad name">#123</color>
    <string name="ok">Hi</string>
</resources>""")
        self.write("res/layout/Bad-name.xml", '<View text="@string/"/>')
        self.write("App.kt", "val msg = R.string.\n")
        self.write("App.java", "int x = R.string.;")
        result = analyze_project(self.root)
        self.assertEqual([s["name"] for s in result["symbols"]], ["@string/ok"])
        problems = [(d["path"], d["line"], d["column"], d["message"])
                    for d in result["diagnostics"]]
        self.assertIn(("App.java", 1, 9, "Incomplete R reference"), problems)
        self.assertIn(("App.kt", 1, 11, "Incomplete R reference"), problems)
        self.assertIn(("res/values/names.xml", 2, 6, "Missing resource name"), problems)
        self.assertIn(("res/values/names.xml", 3, 18, "Invalid resource name"), problems)
        self.assertIn(("res/layout/Bad-name.xml", 1, 13, "Incomplete resource reference"), problems)
        self.assertTrue(any("filename" in problem[3] for problem in problems))

    def test_malformed_xml_recovery(self):
        self.write("res/layout/broken.xml", "<View>\n  😀</Other>")
        self.write("res/values/dtd.xml", '<!DOCTYPE resources><resources/>')
        result = analyze_project(self.root)
        self.assertEqual([s["name"] for s in result["symbols"]], ["@layout/broken"])
        self.assertEqual([(d["line"], d["column"]) for d in result["diagnostics"]][:1], [(2, 7)])
        self.assertTrue(all("Invalid XML" in d["message"] for d in result["diagnostics"]))
        self.assertEqual(len(result["diagnostics"]), 2)

    def test_custom_view_attributes_and_literal_text(self):
        self.write("res/values/attrs.xml", """<resources>
    <declare-styleable name="Widget">
        <attr name="android:text"/>
        <attr name="mode" format="enum"><enum name="wide" value="1"/></attr>
    </declare-styleable>
    <string name="literal">"@string/literal_text"</string>
</resources>""")
        self.write("res/layout/widget.xml", '<Widget mode="?attr/mode"/>')
        self.write("Widget.java", """int[] attrs = R.styleable.Widget;
int text = R.styleable.Widget_android_text, mode = R.styleable.Widget_mode;""")
        result = analyze_project(self.root)
        self.assertEqual(result["diagnostics"], [])
        self.assertEqual({s["name"] for s in result["symbols"]}, {
            "@layout/widget", "@styleable/Widget", "@styleable/Widget_android_text",
            "@styleable/Widget_mode", "@attr/mode", "@string/literal"})

    def test_many_keys_across_scan_batches(self):
        for i in range(1025):
            self.write(f"res/drawable/icon_{i}.png", "")
        self.write("App.java", "import static com.example.R.drawable.*;\n" +
                   "".join(f"int d{i} = R.drawable.icon_{i};\n" for i in range(1026)))
        result = analyze_project(self.root)
        self.assertEqual(len(result["symbols"]), 1025)
        self.assertEqual([e["message"] for e in result["diagnostics"]],
                         ["Unresolved resource @drawable/icon_1025"])
