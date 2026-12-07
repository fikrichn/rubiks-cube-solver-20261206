# Rubik's Cube Solver

[![Competition](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/fikrichn/rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/fikrichn/rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A fast, deterministic Rubik's Cube solver for the make.fun bounty **Build the best Rubik's Cube solver, 6 December 2026**.

## How it works

`main.ts` (Node 22, TypeScript, no dependencies) solves each scrambled 3x3x3 cube
and writes the move string to `/output/<id>/solution.txt`. The solver combines a
two-phase search with pattern-database pruning, tuned for short solutions in the
half-turn metric under a strict time budget.

## Results

- Practice set: **745.064** points, 10/10 cubes solved
- Average solution length: ~17.8 moves
- Runtime: ~35 seconds for the full set of 10 (limit: 60 seconds)
- Deterministic: repeated runs produce byte-identical output

## Usage

The program runs as `node /bot/main.ts` with instances under `/input/<id>/` and
writes answers to `/output/<id>/solution.txt`, as specified by the competition kit.

## License

See [LICENSE](LICENSE). Notes in Indonesian: [RINGKASAN.md](RINGKASAN.md).
