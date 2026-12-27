# Digital Detective — Week 3 Research Analysis Tools

This package analyzes the combined CSV export downloaded from the game's `/admin` researcher dashboard.

## Quick start

1. Extract this package.
2. Copy the `.py` files and `requirements-analysis.txt` into your `cyber_literacy_game_starter` project root (the folder containing `main.py`).
3. Open VS Code in that folder and activate your `.venv` environment.
4. Run `pip install -r requirements-analysis.txt`.
5. Practise on the included synthetic sample:
   - `python analyze_research_data.py --input demo_research_game_export.csv --output demo_analysis_results`
6. After pilot participants complete the game, export their real CSV from `/admin`, put it in the project root, and run:
   - `python analyze_research_data.py --input pilot_research_game_export.csv --output pilot_analysis_results`

`make_demo_csv.py` can generate a new synthetic test export. All demo data are fictional and must never be reported as research results.

Read `BEGINNER_ANALYSIS_GUIDE.md` before analyzing pilot data. It explains each output and how to hand-check three participant records.

## Important research cautions

- Keep development/test, pilot and main-study records separate.
- The A/B item pair map is provisional; it does not prove equal item difficulty.
- A 2–3 person pilot is for usability and feasibility, not strong conclusions about learning effectiveness.
- Never edit raw participant responses to force agreement with an analysis output.
