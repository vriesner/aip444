// AIP444 Lab-07
// show-chunk.ts

import { getCollection } from "./lib";

(async () => {
  const id = process.argv[2];
  const collection = await getCollection();
  const res = await collection.get({ ids: [id] });
  console.log(res.documents[0]);
})();