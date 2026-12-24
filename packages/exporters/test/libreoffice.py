"""Asks a real LibreOffice about extensions, in a profile of its own that is thrown away.

Reads a job as JSON from standard input and writes the answers as JSON:
  profile    an empty folder for the user profile
  extensions paths of the .oxt files to install
  questions  [{locale: "az-Arab", words: [...]}, ...]
  menus      true to read the language lists of Format > Character (needs a display)

Extensions are installed through the ExtensionManager service, as the dialog in LibreOffice does.
The unopkg command would do as well, but it refuses to run for the root user of a container.
"""
import json
import os
import signal
import subprocess
import sys
import time
import uuid

import uno
import unohelper
from com.sun.star.beans import NamedValue, PropertyValue
from com.sun.star.lang import Locale
from com.sun.star.task import XInteractionHandler
from com.sun.star.ucb import XCommandEnvironment

SPELLER = "com.sun.star.linguistic2.XSpellChecker"


class Approve(unohelper.Base, XInteractionHandler):
    def handle(self, request):
        approve = uno.getTypeByName("com.sun.star.task.XInteractionApprove")
        for choice in request.getContinuations():
            if choice.queryInterface(approve):
                choice.select()
                return


class Environment(unohelper.Base, XCommandEnvironment):
    def getInteractionHandler(self):
        return Approve()

    def getProgressHandler(self):
        return None


class Office:
    def __init__(self, profile, visible):
        pipe = "spellseed" + uuid.uuid4().hex
        command = ["soffice", "-env:UserInstallation=file://" + profile, "--norestore", "--nologo", "--nodefault",
                   "--accept=pipe,name=%s;urp;" % pipe]
        if not visible:
            command.append("--headless")
        self.process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        local = uno.getComponentContext()
        resolver = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
        for _ in range(300):
            try:
                self.context = resolver.resolve("uno:pipe,name=%s;urp;StarOffice.ComponentContext" % pipe)
                return
            except Exception:
                time.sleep(0.2)
        self.kill()
        raise RuntimeError("LibreOffice did not start")

    def service(self, name):
        return self.context.ServiceManager.createInstanceWithContext(name, self.context)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        try:
            self.service("com.sun.star.frame.Desktop").terminate()
        except Exception:
            pass  # The connection breaks while LibreOffice says goodbye.
        try:
            self.process.wait(20)
        except subprocess.TimeoutExpired:
            self.kill()

    def kill(self):
        os.killpg(self.process.pid, signal.SIGKILL)
        self.process.wait()


def locale_of(tag):
    parts = tag.split("-")
    if len(parts) <= 2 and all(len(p) in (2, 3) for p in parts):
        return Locale(parts[0], parts[1] if len(parts) == 2 else "", "")
    region = next((p for p in parts[1:] if len(p) == 2 and p.isupper()), "")
    return Locale("qlt", region, tag)


def ask(office, questions):
    speller = office.service("com.sun.star.linguistic2.LinguServiceManager").getSpellChecker()
    interface = office.context.getValueByName("/singletons/com.sun.star.reflection.theCoreReflection").forName(SPELLER)
    no_options = uno.Any("[]com.sun.star.beans.PropertyValue", ())

    def call(method, word, locale):
        # Called by name, pyuno picks an older method of the same name that wants a number for the language.
        return uno.invoke(interface.getMethod(method), "invoke", (speller, (word, locale, no_options)))[0]

    answers = []
    for question in questions:
        locale = locale_of(question["locale"])
        words = {}
        for word in question["words"]:
            other = call("spell", word, locale)
            words[word] = {"known": bool(call("isValid", word, locale)), "suggestions": list(other.getAlternatives()) if other else []}
        answers.append({"locale": question["locale"], "supported": speller.hasLocale(locale), "words": words})
    return answers


def menus(office):
    document = office.service("com.sun.star.frame.Desktop").loadComponentFromURL("private:factory/swriter", "_blank", 0, ())
    ui = office.service("org.libreoffice.uitest.UITest")
    time.sleep(1)
    ui.executeDialog(".uno:FontDialog")
    for _ in range(50):
        dialog = ui.getTopFocusWindow()
        if "cbWestLanguage" in dialog.getChildren():
            break
        time.sleep(0.2)
    lists = {}
    for name, box in (("western", "cbWestLanguage"), ("complex", "cbCTLLanguage")):
        control = dialog.getChild(box)
        state = lambda: {p.Name: p.Value for p in control.getState()}
        entries = []
        for position in range(int(state()["EntryCount"])):
            control.executeAction("SELECT", (PropertyValue("POS", 0, str(position), 0),))
            entries.append(state()["Text"])
        lists[name] = entries
    dialog.getChild("cancel").executeAction("CLICK", ())
    time.sleep(0.5)
    document.close(True)
    return lists


def main():
    job = json.load(sys.stdin)
    installed = []
    with Office(job["profile"], False) as office:
        manager = office.context.getValueByName("/singletons/com.sun.star.deployment.ExtensionManager")
        for path in job["extensions"]:
            package = manager.addExtension("file://" + path, (NamedValue("SUPPRESS_LICENSE", "1"),), "user", None, Environment())
            installed.append({
                "id": package.getIdentifier().Value,
                "version": package.getVersion(),
                "name": package.getDisplayName(),
                "publisher": package.getPublisherInfo().First,
                "description": package.getDescription(),
                "registered": bool(package.isRegistered(None, Environment()).Value.Value),
            })
    # Languages are read when LibreOffice starts, so it has to start again, as for every user.
    with Office(job["profile"], job.get("menus", False)) as office:
        answers = ask(office, job["questions"])
        result = {"installed": installed, "answers": answers}
        if job.get("menus"):
            result["menus"] = menus(office)
    json.dump(result, sys.stdout)


main()
