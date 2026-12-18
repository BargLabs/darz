# Starter lessons

Version 1, 17 December 2026. These 14 optional examples use `darz-lesson-0.2`. Each checks one line at a time; the [starter lessons page](https://www.barglabs.ai/writing/starter-lessons) describes their examples and limitations. They are not proof that a gate is sound. Review each rule and its false positives before adopting it.

Copy only the lessons you want into `.github/darz/lessons/` in your repository. Replace `@your-org/your-team` with the actual responsible GitHub user or team. This is a syntactically valid placeholder, not a real owner: Darz reports the team as written and does not verify its members. A person other than the author or an agent must approve the lesson file change on the final pull request head before check 7 enforces it. Unapproved changes fail the check; they do not silently activate the lesson.

To retire a lesson, add a `retired` object with an `on` date (`YYYY-MM-DD`) and a nonempty `reason`, and have that file change approved through the same process. A retired lesson is not in force. Revisit model-behaviour lessons after model upgrades, and consider moving stable codebase invariants into your normal static analysis.

The files in `lessons/starter/` are examples. Darz reads its own lessons from `.github/darz/lessons/`; it does not activate the starter pack in place.
