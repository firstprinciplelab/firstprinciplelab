import rawnodeHttp from "../src/index.js";

const app = rawnodeHttp();

app.use(rawnodeHttp.json());

app.get("/", (req, res) => {
  res.type("text/plain").send("hello");
});

app.get("/users/:id", (req, res) => {
  res.json({ id: req.params.id, q: req.query });
});

app.listen(3000, () => console.log("listening on :3000"));
