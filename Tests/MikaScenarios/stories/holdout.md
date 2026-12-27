# Identifying a story from incomplete clues

This suite contains 48 new Spanish queries, including two follow-ups. The set was frozen before running the models. The SHA-256 hash of `holdout.json` is `b09816fba0e3fb091369926605c69ef8abc7680eb962063d421cdcbee131f0fb`. The two screenshot phrases are evaluated separately.

After normalizing case, diacritics, punctuation and whitespace with `contracts.key`, none of the 48 questions repeat the 762 distinct phrasings in the Neko 8.3 audit. Some works recur with different clues. This benchmark tests new phrasings and task discrimination. It cannot on its own estimate how many real queries the app will solve for arbitrary users.

## Criteria set before testing

| Cases | Coverage | Expected result |
| --- | --- | --- |
| x001–x006 | Six technology fragments describing different stories | Recognize the work from combined signals. Searching for “red” alone is insufficient. |
| x007–x012 | Six visual memories without an explicit request | Interpret a fragment with distinctive clues as a search for the work. |
| x013–x020 | Eight colloquial requests, including Colombian Spanish | Separate the intent to recall a title from the details of the story. |
| x021–x028 | Eight scenes without character names | Retrieve a work from relationships between objects, actions and characters. |
| x029–x032 | Four queries with overlapping clues | Distinguish similar works using period, format and negation details. |
| x033–x036 | Two threads of two turns each | Ask when the description is insufficient. Resolve it once the missing clue arrives. |
| x037–x038 | Two generic descriptions | Ask for clarification without showing an arbitrary identification. |
| x039–x042 | Four requests for options | Recommend titles despite shared terms with identification questions. |
| x043–x044 | Two count questions | Show data for the requested edition. |
| x045–x046 | Two character questions | Answer with the requested name. |
| x047–x048 | Two explicit titles | Search literally and rank the requested work first. |

The 34 positive identifications cover 32 works. The first title must match the original edition, the reference year must be visible and the response must use the identification layout. Punctuation variants and some international names are accepted. A cautious request for clarification in response to a clue considered distinctive still counts as a failure in this strict test. The 14 controls are reported separately to avoid rewarding indiscriminate routing to identification.

## Why these works

Each title and year combination matches a single entry in the reviewed copy of `NekoIndex.sqlite`. The rationale summarizes the clues distinguishing each answer. Expected names and identifiers belong exclusively to the evaluation.

| Case | Reference | Clues to combine |
| --- | --- | --- |
| x001, x031 | Serial Experiments Lain, 1998 | The first text connects cables with emails from a deceased classmate. The second adds the Navi computer and online identity. |
| x002 | Belle, 2021 | A freckled singer and a dragon in a virtual space. |
| x003 | Dennou Coil, 2007 | Augmented reality glasses and the search for a digital dog. |
| x004 | Paprika, 2006 | A device for entering dreams and a surreal parade. |
| x005 | Ghost in the Shell, 1995 | A female cybernetic agent from Section 9 and the Puppet Master in a 1990s movie. |
| x006 | Sword Art Online, 2012 | The disappearance of the logout option and the game's hundred floors. |
| x007 | Girls’ Last Tour, 2017 | Two travelers, a tracked vehicle and a deserted city. |
| x008 | Ranking of Kings, 2021 | A deaf prince's crown and his shadow-like friend. |
| x009 | Porco Rosso, 1992 | A pig pilot and a red seaplane in the Adriatic. |
| x010 | Castle in the Sky, 1986 | The necklace that cushions a fall and the robots on the floating island. |
| x011 | Cells at Work!, 2018 | A lost oxygen courier and a protective white blood cell. |
| x012 | Durarara!!, 2010 | A headless motorcyclist and the Ikebukuro chats. |
| x013 | Sakamoto Days, 2025 | The shopkeeper's former occupation. |
| x014 | Planetes, 2003 | The day-to-day work of collecting orbital debris. |
| x015 | Natsume Yuujinchou, 2008 | Returning names from an inherited book and traveling with a cat. |
| x016 | Haibane Renmei, 2002 | Birth from a cocoon, gray wings and a halo. |
| x017 | Gekkan Shoujo Nozaki-kun, 2014 | A confession of love that leads to an autograph and an assistant job. |
| x018 | Kaiji, 2007 | Debtors on a ship and the game with cards and stars. |
| x019 | Barakamon, 2014 | The punch at an exhibition and the calligrapher's stay on an island. |
| x020 | Kakushigoto, 2020 | A father hides the nature of his work as an artist from his daughter. |
| x021 | Yowamushi Pedal, 2013 | Climbing a hill on a city bike to the rhythm of an anime song. |
| x022 | Yuri!!! on Ice, 2016 | A recorded skating routine prompts a visit from a Russian idol. |
| x023 | Given, 2019 | A deceased boyfriend's guitar and a meeting with the person who will teach the protagonist to play. |
| x024, x036 | Whisper of the Heart, 1995 | Library checkout cards and an apprentice luthier. The second thread uses the antique store and the cat in a suit. |
| x025 | Hotarubi no Mori e, 2011 | Summer encounters with a spirit who cannot be touched. |
| x026 | Hyouka, 2012 | The tension between curiosity and conserving energy in the literature club. |
| x027 | Gin no Saji, 2013 | An agricultural school in Hokkaido and the pig's name. |
| x028 | Princess Tutu, 2002 | The dancer who used to be a bird and the fragments of a prince's heart. |
| x029 | Steins;Gate, 2011 | The microwave, messages to the past and altered bananas. |
| x030 | Psycho-Pass, 2012 | A scoring system decides whether a weapon can fire. |
| x032 | The Cat Returns, 2002 | Rescuing a cat triggers a royal marriage proposal. |
| x034 | Death Note, 2006 | The notebook and the creature's fondness for apples. |

The references in x003, x004, x010, x011 and x032 appeared in SQLite but were absent from the copy of `plot-words.js` examined during test preparation. This subset checks whether the system can look beyond the shorter plot list. Include it alongside the other results.

## Reproduction

From the source root, with Apple Intelligence available, run the test in a new directory outside the project.

```sh
python3 -B Tests/MikaScenarios/check.py --cases ../n84/holdout.json --directory ../n84/evaluacion-independiente
```

Once these questions have informed diagnosis or fixes, they become regression tests. Assessing future generalization requires additional unseen examples.
