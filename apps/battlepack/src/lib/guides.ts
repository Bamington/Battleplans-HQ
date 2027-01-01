/**
 * guides.ts — the short guides behind Get Started.
 *
 * One per step of the checklist, opened in <GuideModal> from the Get Started
 * column and from the editor's What's Next card.
 *
 * WRITTEN AGAINST THE SCREENS. Every control named in bold here is a label in
 * the app. Rename one and its guide has to change with it, so search this file
 * when you do.
 */

export type GuideKey = 'page' | 'create' | 'publish' | 'share' | 'signups' | 'run';

export interface Guide {
  title: string;
  /** Markdown. */
  body: string;
}

export const GUIDES: Record<GuideKey, Guide> = {
  page: {
    title: 'Setting up your page',
    body: `
Your page is where people land when they look you up. Your events appear on it by themselves as you publish them.

1. Choose **Edit Store Profile** or **Edit Club Profile** from the menu under your picture.
2. In **Basics**, add your logo and check your page's address. A club also turns its page public here.
3. In **Info**, write a few lines about who you are, and add your website or Discord.

### Worth adding later

- **Pages** are for things that don't change, such as house rules or where to park. Write one once and link it from any event.
- **Theme** gives the page its own colour and background.
`,
  },

  create: {
    title: 'Creating an event',
    body: `
Press **New Battlepack** and answer three short steps. Nothing is public until you publish, so you can experiment freely.

1. **Event Basics:** the name, the game and who is running it.
2. **Event Rounds:** when it's on. We build a timetable from your answers, and you can change any of it afterwards.
3. **Registration:** how people sign up.

### Which type of event?

- **One-Day Tournament** suits a tournament, a learn-to-play or a club night. Set **Repeats** for something weekly or monthly.
- **Multi-Day Tournament** suits a weekend event. Each day gets its own timetable.
- **League** suits games played over several weeks. Choose how many rounds and how long each one lasts, and players arrange their own games.

The game can't be changed after you create the event, so check that before you finish.
`,
  },

  publish: {
    title: 'Publishing an event',
    body: `
Publishing puts your event at its own address, where anyone can read it.

1. Open the event and choose **Publish** at the bottom of the list on the left.
2. Finish anything it says is incomplete. If you don't want a section, remove it with the pencil at the top of the list.
3. Check the address, then press **Publish**.

**The address is permanent.** It can't be changed later or used for another event, so give practice events a throwaway name.

Everything else stays editable. If people have the event in their calendar and you change the date, we email them, and we ask you first.

### If you take bookings on BattlePlan

Tick **Hold tables** before you publish and those tables can't be booked while the event is on. Unpublishing releases them.
`,
  },

  share: {
    title: 'Sharing an event',
    body: `
Open the event, choose **Publish**, and press the address to copy it. Then paste it wherever your players are.

- **Facebook and Discord** show the event's name and picture when you paste the link.
- **In the shop**, the link is short enough to print on a poster.
- **On your page**, the event is already listed.

People don't need an account to read an event or add it to their calendar. They need a free one to sign up.
`,
  },

  signups: {
    title: 'Taking sign-ups',
    body: `
Open the event and choose **Registration**. If it isn't in the list, use **Add Category**.

- **On BattlePack:** people press **I'm going** on the event's page, and you see them in the list here.
- **Link out:** sign-ups happen on your own site. We show the link, but we can't see who signed up.

### Managing the list

- **Max Participants** sets a limit. With **Allow a waitlist** on, the next person moves up when somebody leaves.
- You can add people yourself by username, even when the event is full.
- **Add a walk-in instead** adds somebody by name who has no account.
`,
  },

  run: {
    title: 'Running the day',
    body: `
### Before people arrive

1. Open the event and add **Scoring** with **Add Category**.
2. Choose **Matches** to pair players against each other, or **Points** to type in a score for each player.
3. Turn on **Show pairings and standings on the event page** if you want players to follow along on their phones.

### As people arrive

Add anyone without an account as a walk-in, in **Registration**. They're paired and scored like everybody else.

### Each round

1. Choose **Pairings**, pick the round and press **Pair this round**. Round one is random. After that, people play others on a similar score.
2. Players can report their own results from the event's page. Nothing counts until you confirm it.
3. Confirm the results, then pair the next round.

If somebody leaves early, drop them in **Registration** rather than removing them. Their results stay, and they aren't paired again.

### On a big screen

With pairings or standings showing, **Scoring** gives you a second address for a TV or projector. It shows the current round and the standings, and refreshes by itself.
`,
  },
};
