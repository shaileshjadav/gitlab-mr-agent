import { gitlabMRReview } from "./gitlab-mr-review.js";
import { gitlabMRIndexing } from "./gitlab-mr-indexing.js";
import { gitlabRepoIndexing } from "./gitlab-repo-indexing.js";
import { gitlabMRUpdate } from "./gitlab-mr-update.js";

export const functions = [gitlabMRReview, gitlabMRIndexing, gitlabRepoIndexing, gitlabMRUpdate];
