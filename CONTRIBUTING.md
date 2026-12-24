# Contributing

Thanks for taking a look. Bug reports and ideas are welcome as [issues](https://github.com/sultan-builds/pto-planner/issues).

## Set up

You need Node.js 22 or newer and Google Chrome.

```
git clone https://github.com/sultan-builds/pto-planner.git
cd pto-planner
npm install
npm start
```

Then open http://127.0.0.1:8765/.

## Make a change

1. Create a branch.
2. Balance and date rules go in `pto-core.js`, which must not touch the page. Add a test in `tests/` for each new rule.
3. Everything on screen goes in `index.html`, `style.css` and `app.js`. Add a browser test in `e2e/` for new behaviour.
4. If you add a file the page needs, add it to the `FILES` list in `sw.js`, or it will be missing offline.
5. If you add a field to a person or the policy, also check it in `readPerson` or `readPolicy`. Fields that are not listed there are dropped from backups and share links.
6. Run `npm run format`, then `npm run lint`, `npm run coverage` and `npm run e2e`.
7. Open a pull request that says what changed and why.

Text typed by people can arrive through a shared link, so always pass it through `esc()` before putting it in HTML.
