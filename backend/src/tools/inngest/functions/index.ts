import { gitlabMRReview } from "./gitlab-mr-review.js";
import { gitlabMRIndexing } from "./gitlab-mr-indexing.js";
import { gitlabRepoIndexing } from "./gitlab-repo-indexing.js";

export const functions = [gitlabMRReview, gitlabMRIndexing, gitlabRepoIndexing];
