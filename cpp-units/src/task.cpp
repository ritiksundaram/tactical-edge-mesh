#include "task.h"

void to_json(nlohmann::json &j, const Task &task) {
  j = nlohmann::json{{"title", task.title},
                     {"done", task.done},
                     {"deleted", task.deleted},
                     {"callsign", task.callsign},
                     {"lat", task.lat},
                     {"lng", task.lng},
                     {"status", task.status}};
  if (!task._id.empty()) {
    j["_id"] = task._id;
  }
}

void from_json(const nlohmann::json &j, Task &task) {
  task._id = j.value("_id", "");
  task.title = j.value("title", "");
  task.done = j.value("done", false);
  task.deleted = j.value("deleted", false);
  task.callsign = j.value("callsign", "");
  task.lat = j.value("lat", 0.0);
  task.lng = j.value("lng", 0.0);
  task.status = j.value("status", "");
}
