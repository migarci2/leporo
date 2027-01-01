# Make an article work with Leporo

Put one block of JSON in the HTML of a page you publish. When a reader activates Leporo in Chrome, they can see what the article teaches and choose what to keep in their graph. The block runs no code. It needs no account, callback, tracking, server or API key.

## Paste the block

Here is the complete markup for an article that teaches one idea and assumes an earlier one. Adapt the title, summary and IDs to your own article. You can also [copy the two-concept example](../web.html#publish).

```html
<script type="application/leporo+json">
{
  "format": "leporo-page/1",
  "title": "Finding the closest point on a trail",
  "concepts": [
    {
      "id": "segment-clamping",
      "title": "Clamping a projection to a segment",
      "summary": "Project onto the whole line. If the projection falls beyond an endpoint, use that endpoint instead.",
      "requires": ["projection"]
    }
  ]
}
</script>
```

Use the page’s head or body. Keep the block inline, in the top-level document. On a blog, use the HTML template or an HTML block that preserves the script tag. A code sample printed in the article will only display the markup.

## Choose IDs readers can reuse

Use a stable ID for the same concept across different articles and translations. The example links to Leporo’s [projection lesson](../lesson.html?lesson=projection&from=app/linear-regression) by its ID, `projection`. The article teaches `segment-clamping`, so that is the concept it declares. List a prerequisite even when another site teaches it.

- Set `format` to `leporo-page/1`. Include a page `title` and 1–16 distinct entries in `concepts`.
- Each concept needs an `id`, a `title` and a `summary` stating the idea a reader should retain. Use the article’s language. Titles allow 1–200 characters and summaries 1–700. Use plain, nonblank text without control characters.
- IDs use 1–120 lowercase ASCII letters or digits, with optional single hyphens between groups.
- The optional `requires` array holds up to eight distinct prerequisite IDs. Omit it for an independent concept. A concept cannot depend on itself, directly or indirectly.
- Use only the fields above. Leporo takes the source address from the tab and drops query parameters and fragments. Prefer a distinct path for each article. The resulting HTTP or HTTPS address can be up to 4,096 characters long.

Keep the JSON block within 65,536 UTF-16 code units, including whitespace. String limits also use UTF-16 code units, which JavaScript counts with `.length`.

## Generate the block safely

When generating HTML from a CMS, serialize the object with a JSON encoder. Escape literal less-than signs so that text such as `</script>` inside a title cannot close the element. In JavaScript, the text between the tags can be generated with

```js
const json = JSON.stringify(page).replaceAll('<', '\\u003c')
```

Keep the JSON quotes intact. HTML entities such as `&quot;` would make the block unreadable.

## Test a published page

1. [Download the extension](../site/leporo-chrome.zip) and unzip it. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`. To update the panel and toolbar icon, replace the files in the same folder and click **Reload** on Leporo.
2. Visit the article over HTTP or HTTPS and click the Leporo icon. Check the titles, summaries and prerequisites in the panel. If the declaration is missing, inspect the published HTML for a stripped tag, duplicate blocks or escaped quotes.
3. Check **Send to**. Use **Local** for `leporo serve`, **Web** for the [public app](https://migarci2.github.io/leporo/app.html?graph) or **My own installation** for another trusted HTTPS site or loopback address. Leave the panel open and choose **Review in Leporo**.
4. Check the source, concepts and prerequisites. **Edit draft** lets you change IDs and links. **Save to graph** adds the reading without marking a lesson or check as passed. Visit a concept to see the articles and active lessons that use its ID.

## Read a page without a Leporo block

Select a passage and click the toolbar icon, or click it without a selection to capture the article. Leporo looks in the main document for an article, then a main section, then the page body. The panel shows up to 12,000 characters for you to check and edit. On a compatible page, choose **Use my selection instead** to work on a smaller section.

- **Use your own agent** copies instructions and your edited text. Paste into an agent you trust with its tools off. Paste its JSON reply back into the panel and choose **Preview concepts**. Leporo validates IDs, links and field lengths before you can review the draft.
- **Use Gemini in Chrome** appears if the [on-device Prompt API](https://developer.chrome.com/docs/ai/prompt-api) reports a ready model. The extension does not request a model download.
- **Use the Gemini API** opens an editable passage on your [local server](cli.md#use-gemini-on-your-computer), which can also use Antigravity. Only **Send to Gemini** sends the title and passage to Google. Check the text for private information first.
- On a [Leporo Cloud server](cloud.md#gemini) with a key, you can do the same without the extension. Choose **Graph → Read with Gemini** and paste the passage and its address.
- **Keep a passage** makes a single editable concept from up to 700 characters. If this address is already in your graph, compare the saved version first. With space for another distinct passage, **Keep both passages** adds it to the saved concepts.

## What stays on your device

The extension uses [temporary access to the active tab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) when you click its icon. It skips common form controls, hidden sections and navigation. To exclude a subtree from text capture, add `data-leporo-ignore`. This is a convenience for publishers. Review each excerpt before sharing it with an agent.

The extension remembers your chosen destination. A transfer passes the draft directly to the tab it opens at that address. An unused transfer expires after 15 seconds. Only use an installation you trust. If it is unavailable, choose **Download draft**, then **Graph → Import reading** in the app.

The graph stores each reading’s title, concepts, source address and origin label in the browser profile for that app’s origin. Sites that differ only by a query or a fragment share one reading address. Local and hosted graphs are separate. Download readings you want to keep before clearing site data. Removing a reading leaves lesson progress intact.
