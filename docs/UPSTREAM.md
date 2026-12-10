# Upstream components

BoardPilot starts from the MIT-licensed BoardLoupe parser, normalized model,
renderer, search and board inspection UI. Attribution is preserved in LICENSE and
THIRD_PARTY_NOTICES.md. This is a derivative application, not an independent rewrite
of those components.

- Repository: https://github.com/Hands-On-Security/BoardLoupe
- Imported commit: `b8240c94d3507868d48398882c46fd6514d3324b`
- Imported 2026-12-10; original tests and licensed public fixtures retained.
- Original format status and limitations: FORMAT_MATRIX.md.
- Additional origins include OpenBoardView and eagleview, as detailed in the notices.

The desktop shell, library, schematic integration and repair workspace are developed
in this repository. FlexBV is a functional reference, not a code dependency.
No customer schematic or boardview file is included in the repository or release.

Selected MIT parsers from TRACE Boardviewer are vendored under `src/vendor/trace`:

- https://github.com/trace-boardviewer/trace-boardviewer
- Commit `4082c45bf2ab58f6ff3edbcfc1272bcf189c2be7`, imported 2026-12-10.
- EAGLE, Altium, EasyEDA Standard/Pro, IPC-2581/356, ODB++ and HyperLynx, plus their shared helpers.
- The board-only types were extracted, the import-limits path adjusted, and an
  unused pinlist option removed. The parsers otherwise retain their upstream logic.
- `src/formats/extended.ts` converts their millimetre geometry into our renderer model.
- Synthetic tests in `fixtures/trace` derive from the same MIT source. No private
  customer design is included. `LICENSES/TRACE.txt` contains the original notice.

These are partial boardview importers, not full CAD editors. Their per-file
diagnostics disclose omitted routing, unsupported shapes and estimated geometry.
