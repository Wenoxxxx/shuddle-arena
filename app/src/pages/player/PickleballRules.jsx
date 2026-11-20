import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';

const SECTIONS = [
  {
    title: 'Scoring',
    points: [
      'Games are played to 11 points, win by 2. Some categories play to 15 or 21; the category shows which.',
      'Matches are one game or best of three, set per category.',
      'Side-out scoring: only the serving side scores. When the receiving side wins a rally, no point is scored and the serve changes.',
      'Some tournaments use rally scoring instead, where every rally scores a point. The umpire scoreboard shows which one applies.',
    ],
  },
  {
    title: 'Calling the score in doubles',
    points: [
      'The score is called as serving score, receiving score, server number, for example 4-2-1.',
      'Each game starts at 0-0-2: the first serving team gets only one server before the first side-out.',
      'When server 1 loses a rally, their partner becomes server 2. When server 2 loses a rally, the serve passes to the other team (side-out).',
      'After a side-out, the player on the right side of the court serves first.',
    ],
  },
  {
    title: 'Serving',
    points: [
      'The serve is underhand and goes diagonally, crosscourt into the opposite service court.',
      'The server stands on the right side when their team’s score is even and on the left when it is odd.',
      'When the serving team wins a point, the server switches sides with their partner and serves again. Receivers do not switch.',
    ],
  },
  {
    title: 'Two-bounce rule',
    points: [
      'The serve must bounce before the receiver returns it, and the return must bounce before the serving team plays it.',
      'After those two bounces, players may volley (hit the ball in the air) or play it off the bounce.',
    ],
  },
  {
    title: 'The kitchen (non-volley zone)',
    points: [
      'The kitchen is the 7-foot zone on each side of the net.',
      'You may not volley while standing in the kitchen or touching its line, and your momentum after a volley may not carry you into it.',
      'You may enter the kitchen at any time to play a ball that has bounced.',
    ],
  },
  {
    title: 'Timeouts',
    points: ['Each team has 2 timeouts per game unless the tournament sets a different number. Timeouts do not carry over to the next game.'],
  },
];

/** Plain-language pickleball rules for players, linked from pickleball tournaments. */
export default function PickleballRulesPage() {
  return <Page>
    <PageHeader eyebrow="Compete" title="Pickleball rules" description="How pickleball matches are played and scored in Shuddle Arena tournaments." />
    <div className="grid gap-4 md:grid-cols-2">
      {SECTIONS.map(section => <Card key={section.title}>
        <CardHeader><CardTitle className="text-base">{section.title}</CardTitle></CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            {section.points.map(point => <li key={point}>{point}</li>)}
          </ul>
        </CardContent>
      </Card>)}
    </div>
  </Page>;
}
