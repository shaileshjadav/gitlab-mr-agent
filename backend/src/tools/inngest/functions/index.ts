import { gitlabMRReview } from "./gitlab-mr-review.js";
import { gitlabMRIndexing } from "./gitlab-mr-indexing.js";

export const functions = [gitlabMRReview, gitlabMRIndexing];
