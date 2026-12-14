# Pennsylvania Health Inspection Report Generator

Fill in a form, get a printable Montgomery County (MCOPH) Inspection Report for Food
Establishments.

## Use it

Open `generator/index.html` in a browser (double-click it; no server or install needed).
The live site is deployed with `release.sh`; see `DEPLOYMENT_STEPS.md`.

- Every field on the report is an input on the left; the report updates live on the right.
  On a phone, the **Entry / Preview** switch at the top shows one at a time.
- Fields with common values (municipality, purpose, temperature items and locations,
  violation codes, ...) suggest them as you type or click, and still accept any text.
- Item statuses start at the most common value seen for that item. Adding a violation
  marks its item **OUT** and fills in the usual code and its title. Past comments for
  the violation, and for the inspection comments, are found by typing in their search
  box; pressing Enter adds whatever you typed instead.
- Leave **Total violations** and **Risk violations count** blank to count them from the
  observations.
- **Print / Save PDF** prints only the report pages (US Letter).
- Everything entered is kept in the browser between visits. **New report** clears it.

Other layouts (the PA Dept. of Agriculture 57-item form and Chester County's 55-item
form) are still defined in `generator/templates.js` and supported by the code, but their
picker is hidden (`.form-layout` in `generator/app.css`) while only Montgomery County is
offered. JSON save/load is hidden too: press **Ctrl+Shift+Alt+J** (Mac:
**Cmd+Shift+Option+J**) to show or hide its buttons. The setting is remembered.

## Refresh the suggestions from more samples

Put more report PDFs or saved Montgomery County report pages (`.html`, any subfolder)
into `sample-data/` (git-ignored; byte-identical duplicates are skipped), then:

```sh
python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/extract_field_options.py
```

That rewrites `generator/field-options.js`, which is published with the site:

- Only Montgomery County suggestions are included. Add `--all-forms` to include the PDA
  and Chester ones too.
- Anything that looks like personal information (a person's name, an email address, a
  phone number other than a health office's public line) is left out; see `tools/pii.py`.
  Add `--show-removed` to review what was dropped. Detection is pattern-based, so skim
  the list after adding a new batch of samples.
- Add `--dump-json some/dir` to also write each parsed report as JSON.
