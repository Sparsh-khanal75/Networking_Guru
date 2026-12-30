# Packet & Shield

A 24-week networking and cybersecurity course: 168 study days, 12 questions a day, interactive labs and adaptive revision. Networking comes first, then Security+ SY0-801, then SOC practice.

## Run it

The site is static and has no build step.

```bash
python3 -m http.server 8000 --directory site
```

Open http://localhost:8000. Progress is kept in the browser.

The live site is https://packet-and-shield.vercel.app. Vercel serves the `site` folder and updates it on every push to `main`.

## Status

| Phase | Weeks | Content | Labs |
|---|---|---|---|
| 1, done | 1 to 5 | Models, Ethernet, subnetting, transport, services (35 days, 420 questions) | Packet journey, subnet workbench, switch and ARP, TCP, DNS, packet capture, tickets |
| 2, done | 6 to 10 | Switching, routing, edge, wireless, operations, troubleshooting (35 days, 420 questions) | Route lookup, ACL and firewall rules |
| 3, done | 11 to 16 | Security concepts, cryptography, threats, vulnerabilities, attacks, AI (42 days, 504 questions) | Cryptography bench |
| 4 | 17 to 22 | Architecture, resilience, hardening, IAM, monitoring, incident response | SOC console |
| 5 | 23 to 24 | Governance, risk and final review | Security+ mock exam opens |

## Add lessons

Lessons live in `content/src/week-NN.txt`. The compiler turns them into JSON for the site and stops if anything is wrong.

```bash
node tools/build.mjs --report
```

```bash
python3 tools/check_subnets.py
```

The compiler checks for 12 questions a day, four different options, an explanation, a diagram, a hands-on task, a plain opening, a "how to read it" line, an explained abbreviation everywhere, a plain meaning for each command, short sentences, duplicate questions, balanced answer positions, and that the right answer is not usually the longest. `--full` also demands all 168 days, 2,016 questions, at least 12 questions for each of the 27 Security+ objectives, and every topic in `content/topics-sy0-801.txt` taught in a lesson with that objective's tag. That list is condensed from the official objectives, version 2.0. The day-by-day outline is in `content/plan.md`.

| Line | Meaning |
|---|---|
| `=== 8 \| Title \| skill \| C2,2.5 \| lab` | Starts a day. Tags are CCNA domains (`C1` to `C5`) or Security+ objectives |
| `GOAL:` and `DO:` | Learning goal and hands-on task |
| `EASY:` | Everyday comparison that opens the lesson |
| `SEE:` | How to read the diagram or table above it |
| `## `, `- `, `> `, `$ ` | Heading, bullet, key point, terminal output |
| `FLOW\|`, `BAR\|`, `SEQ\|`, `STACK\|`, `TABLE\|` | Diagrams |
| `T\|term\|definition` | Glossary entry |
| `Q[skill,tag]\|question\|right\|wrong\|wrong\|wrong\|why` | Question. The right answer comes first and is shuffled |

Three files keep the course readable for beginners:

| File | Holds |
|---|---|
| `content/words.txt` | Every technical word and abbreviation in plain English. The site shows it when a reader taps a dotted word |
| `content/commands.txt` | The plain meaning shown beside each command |
| `content/names.txt` | Capital-letter names that need no explanation |

Exam weights and objective names are in `content/blueprint.json`. The objective wording is paraphrased. Check the official CompTIA and Cisco documents before you book an exam.
