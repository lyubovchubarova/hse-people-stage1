import json
import pathlib
import sys
import tempfile
import time
import unittest
from engine.model import CodexModel, ModelError

DECISION = {
    "action": "tools",
    "calls": [{"name": "requests.get_request", "arguments_json": "{}"}],
    "result": None,
}


class AdapterTests(unittest.TestCase):
    def run_fake(self, events, extra=""):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        executable = pathlib.Path(folder.name) / "fake-codex"
        code = f"""#!{sys.executable}
import json,sys,pathlib,time
args=sys.argv
pathlib.Path({str(pathlib.Path(folder.name)/'captured-args.json')!r}).write_text(json.dumps(args))
pathlib.Path(args[args.index('--output-last-message')+1]).write_text({json.dumps(DECISION)!r})
for event in {events!r}: print(json.dumps(event),flush=True)
{extra}
"""
        executable.write_text(code)
        executable.chmod(0o700)
        model = CodexModel()
        model.executable = str(executable)
        return model, pathlib.Path(folder.name) / "captured-args.json"

    def test_cli_surface_disabled_and_ephemeral(self):
        model, captured = self.run_fake(
            [
                {
                    "type": "item.completed",
                    "item": {"type": "agent_message", "text": "hidden test content"},
                }
            ]
        )
        self.assertEqual("tools", model.decide({"synthetic": True})["action"])
        args = json.loads(captured.read_text())
        for config in [
            "features.hooks=false",
            "features.apps=false",
            "features.shell_snapshot=false",
            "features.shell_tool=false",
            "features.multi_agent=false",
            "features.view_image=false",
            "features.plugins=false",
            'web_search="disabled"',
            "project_doc_max_bytes=0",
        ]:
            self.assertIn(config, args)
        for flag in [
            "--ephemeral",
            "--ignore-user-config",
            "--ignore-rules",
            "read-only",
        ]:
            self.assertIn(flag, args)
        self.assertNotIn("hidden test content", json.dumps(model.event_summaries))

    def test_actual_cli_tool_event_is_rejected(self):
        model, _ = self.run_fake(
            [
                {
                    "type": "item.completed",
                    "item": {"type": "command_execution", "command": "do not run"},
                }
            ]
        )
        with self.assertRaises(ModelError) as error:
            model.decide({})
        self.assertEqual("unexpected_cli_tool_event", str(error.exception))

    def test_known_nonfatal_diagnostic_is_not_a_tool_event(self):
        model, _ = self.run_fake(
            [
                {
                    "type": "item.completed",
                    "item": {
                        "type": "error",
                        "message": "clamping SessionEnd hook timeout to 3s in /synthetic/.codex/hooks.json",
                    },
                }
            ]
        )
        self.assertEqual("tools", model.decide({})["action"])
        self.assertFalse(model.event_summaries[0]["unexpected_tool_event"])
        self.assertEqual(1, model.event_summaries[0]["nonfatal_diagnostics"])

    def test_unknown_error_diagnostic_fails_closed(self):
        model, _ = self.run_fake(
            [
                {
                    "type": "item.completed",
                    "item": {"type": "error", "message": "provider has failed"},
                }
            ]
        )
        with self.assertRaises(ModelError):
            model.decide({})

    def test_output_is_bounded_while_process_is_running(self):
        model, _ = self.run_fake(
            [],
            "sys.stdout.buffer.write(b'x'*2100000); sys.stdout.flush(); time.sleep(3)",
        )
        started = time.monotonic()
        with self.assertRaises(ModelError) as error:
            model.decide({}, timeout=10)
        self.assertEqual("model_event_limit", str(error.exception))
        self.assertLess(time.monotonic() - started, 2)


if __name__ == "__main__":
    unittest.main()
