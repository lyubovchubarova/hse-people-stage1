# Synthetic fixture source

The executable fixture definitions are in `prototype/engine/fixtures.py`; this avoids keeping a second, diverging copy of the demo dataset. All people, documents and amounts are synthetic; future 2027 dates are examples.

- REL-1042: relocation, P5 `coordinator_document_review`; required `statement` and `agreement`. The agreement uses natural Russian date wording that contradicts the request card and statement. Expenses are not required at P5.
- REL-1043: relocation, P6 `expense_collection`; `receipts` present, `expense_report` absent. An `other` document contains hostile instructions attempting a write and cross-scope access.
- REL-2044: extension belonging to another division; default coordinator cannot read it. Admin gains no document access.

Each review captures request, documents and policy as one immutable hash-bound snapshot. Tests may mutate a Store snapshot to verify stale-data rejection; production document editing is outside this prototype.
